/*
 * Moving pictures: an animated GIF, a WebM or an MP4 as a token's art. Atlas plays these as they
 * are. Needs the DOM.
 */

/** A video element that has loaded enough of `bytes` to play. */
function videoOf(bytes, type) {
  return new Promise((resolve, reject) => {
    const video = activeDocument.createElement('video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.addEventListener('loadeddata', () => resolve(video), { once: true });
    video.addEventListener('error', () => reject(new Error('The video could not be read')), { once: true });
    video.src = URL.createObjectURL(new Blob([bytes], { type }));
  });
}

/**
 * Waits until the video has put a frame on screen and holds it there. A video that has only loaded
 * draws as nothing: a recorded WebM's first frame need not lie at its very start.
 */
function shownFrame(video) {
  return new Promise((resolve, reject) => {
    video.requestVideoFrameCallback(() => { video.pause(); resolve(video); });
    video.play().catch(reject);
  });
}

/** The first frame of a moving picture, as something a canvas can draw, with a width and a height. */
async function firstFrame(bytes, type) {
  if (!type.startsWith('video/')) return createImageBitmap(new Blob([bytes], { type }));
  const video = await shownFrame(await videoOf(bytes, type));
  const canvas = activeDocument.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  URL.revokeObjectURL(video.src);
  return canvas;
}

/** The moving picture itself, playing: what the studio shows for one it keeps as it is. */
function player(source) {
  const url = URL.createObjectURL(new Blob([source.bytes], { type: source.type }));
  if (!source.type.startsWith('video/')) {
    const image = activeDocument.createElement('img');
    image.src = url;
    image.alt = '';
    return image;
  }
  const video = activeDocument.createElement('video');
  video.muted = true;
  video.loop = true;
  video.autoplay = true;
  video.playsInline = true;
  video.src = url;
  return video;
}

/** The widest a recorded token is: a video grows large fast, and Atlas draws a token far smaller. */
const RECORD_SIDE = 512;
/** The longest loop recorded, in milliseconds. */
const LONGEST = 12000;
const KINDS = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

/**
 * Hands every frame of a moving picture to `show(picture, width, height)`, each for as long as it
 * lasts, once through and no longer than `LONGEST`. A GIF's frames are decoded one by one with
 * their own durations; a video plays through.
 */
async function eachFrame(source, show) {
  if (!source.type.startsWith('video/')) {
    const decoder = new ImageDecoder({ data: source.bytes, type: source.type });
    await decoder.tracks.ready;
    const count = decoder.tracks.selectedTrack.frameCount;
    let spent = 0;
    for (let index = 0; index < count && spent < LONGEST; index++) {
      const { image } = await decoder.decode({ frameIndex: index });
      const lasts = Math.max(20, (image.duration || 100000) / 1000);
      const started = performance.now();
      await show(image, image.displayWidth, image.displayHeight);
      image.close();
      await wait(Math.max(0, lasts - (performance.now() - started)));
      spent += lasts;
    }
    decoder.close();
    return;
  }
  const video = await videoOf(source.bytes, source.type);
  video.loop = false;
  await new Promise((resolve, reject) => {
    let busy = false;
    const stop = () => { video.pause(); resolve(); };
    const frame = async () => {
      if (video.ended || video.currentTime * 1000 >= LONGEST) return;
      if (!busy) {
        busy = true;
        try { await show(video, video.videoWidth, video.videoHeight); } catch (error) { reject(error); return; }
        busy = false;
      }
      video.requestVideoFrameCallback(frame);
    };
    video.addEventListener('ended', stop, { once: true });
    video.addEventListener('timeupdate', () => { if (video.currentTime * 1000 >= LONGEST) stop(); });
    video.requestVideoFrameCallback(frame);
    video.play().catch(reject);
  });
  URL.revokeObjectURL(video.src);
}

/**
 * A moving picture with a frame, a backdrop or a cutout, as one looping video: every frame of the
 * source is drawn into the token as a still picture is, and the drawn frames are recorded, see-through
 * parts included, as a WebM. It takes as long as the loop runs. `studio.compose(side, shape, art)`
 * draws the token from the art it is handed.
 */
async function record(studio) {
  const kind = KINDS.find((type) => MediaRecorder.isTypeSupported(type));
  if (!kind) throw new Error('This Obsidian cannot record WebM');
  const { width, height } = studio.pixels;
  const art = activeDocument.createElement('canvas');
  art.width = width;
  art.height = height;
  const artContext = art.getContext('2d');
  let out = null;
  let recorder = null;
  let track = null;
  const chunks = [];
  await eachFrame(studio.source, async (picture) => {
    artContext.clearRect(0, 0, width, height);
    artContext.drawImage(picture, 0, 0, width, height);
    const made = await studio.compose(RECORD_SIDE, undefined, art);
    if (!out) {
      out = activeDocument.createElement('canvas');
      out.width = made.canvas.width;
      out.height = made.canvas.height;
      const stream = out.captureStream(0);
      [track] = stream.getVideoTracks();
      recorder = new MediaRecorder(stream, { mimeType: kind, videoBitsPerSecond: 4000000 });
      recorder.addEventListener('dataavailable', (event) => { if (event.data.size > 0) chunks.push(event.data); });
      recorder.start();
    }
    const context = out.getContext('2d');
    context.clearRect(0, 0, out.width, out.height);
    context.drawImage(made.canvas, 0, 0, out.width, out.height);
    track.requestFrame();
  });
  if (!recorder) throw new Error('The moving picture has no frames');
  await new Promise((resolve) => { recorder.addEventListener('stop', resolve, { once: true }); recorder.stop(); });
  return { blob: new Blob(chunks, { type: 'video/webm' }), extension: 'webm' };
}

module.exports = { videoOf, shownFrame, firstFrame, player, eachFrame, record, RECORD_SIDE };
