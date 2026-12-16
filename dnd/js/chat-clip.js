// The preview is one JPEG contact sheet. Each client animates the same 12
// tiles locally, so looping never requests another frame from the server.
const limit = 5 * 1024 * 1024;
const tooBig = 'Please trim this clip or export a smaller version (5 MB after compression).';

function canvas(width, height) {
    const element = document.createElement('canvas');
    element.width = width;
    element.height = height;
    return element;
}

function encode(element, type, quality) {
    return new Promise((resolve, reject) => element.toBlob(
        blob => blob?.type === type ? resolve(blob) : reject(new Error('This browser cannot encode the clip.')),
        type, quality
    ));
}

function drawTile(sheet, frame, index, width, height) {
    const scale = Math.min(180 / width, 120 / height);
    const x = (index % 4) * 180 + (180 - width * scale) / 2;
    const y = Math.floor(index / 4) * 120 + (120 - height * scale) / 2;
    sheet.getContext('2d').drawImage(frame, x, y, width * scale, height * scale);
}

// Wrap the browser's compressed WebP frames in the standard animated WebP
// container. Each frame replaces the entire canvas, preserving GIF transparency.
function littleEndian(value, length) {
    return Uint8Array.from({ length }, (_, i) => value >>> (8 * i));
}

function chunk(tag, data) {
    const body = new Blob(data);
    return new Blob([tag, littleEndian(body.size, 4), body, new Uint8Array(body.size % 2)]);
}

async function animatedFrame(element, dimensions, duration) {
    const webp = await encode(element, 'image/webp', 0.72);
    const bytes = new Uint8Array(await webp.arrayBuffer());
    const parts = [];
    for (let offset = 12; offset + 8 <= bytes.length;) {
        const tag = String.fromCharCode(...bytes.subarray(offset, offset + 4));
        const size = new DataView(bytes.buffer).getUint32(offset + 4, true);
        const end = offset + 8 + size + size % 2;
        if (['ALPH', 'VP8 ', 'VP8L'].includes(tag)) parts.push(bytes.subarray(offset, end));
        offset = end;
    }
    return chunk('ANMF', [new Uint8Array(6), dimensions, littleEndian(duration, 3), new Uint8Array([2]), ...parts]);
}

async function prepareGif(file, sheet) {
    if (!window.ImageDecoder) {
        if (file.size > limit) throw new Error(tooBig);
        const still = await createImageBitmap(file);
        try {
            for (let i = 0; i < 12; i++) drawTile(sheet, still, i, still.width, still.height);
        } finally {
            still.close();
        }
        return file;
    }
    const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: 'image/gif' });
    try {
        await decoder.tracks.ready;
        const count = decoder.tracks.selectedTrack.frameCount;
        const compress = file.size > limit;
        if (compress && count > 360) throw new Error(tooBig);
        const frames = [];
        let total = 0;
        let target, dimensions;
        let tile = 0;
        const samples = Math.min(count, 36);
        for (let i = 0; i < (compress ? count : samples); i++) {
            const { image } = await decoder.decode({ frameIndex: i });
            try {
                const { displayWidth: width, displayHeight: height } = image;
                while (tile < 12 && Math.floor(tile * samples / 12) === i) {
                    drawTile(sheet, image, tile++, width, height);
                }
                if (!compress) continue;
                if (!target) {
                    const scale = Math.min(1, 720 / Math.max(width, height));
                    target = canvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
                    dimensions = new Blob([littleEndian(target.width - 1, 3), littleEndian(target.height - 1, 3)]);
                }
                const context = target.getContext('2d');
                context.clearRect(0, 0, target.width, target.height);
                context.drawImage(image, 0, 0, target.width, target.height);
                const frame = await animatedFrame(target, dimensions, Math.max(10, Math.round((image.duration || 100000) / 1000)));
                total += frame.size;
                if (total > limit) throw new Error(tooBig);
                frames.push(frame);
            } finally {
                image.close();
            }
        }
        if (!compress) return file;
        const header = chunk('VP8X', [new Uint8Array([18, 0, 0, 0]), dimensions]);
        const animation = chunk('ANIM', [new Uint8Array(6)]);
        return new Blob([chunk('RIFF', ['WEBP', header, animation, ...frames])], { type: 'image/webp' });
    } finally {
        decoder.close();
    }
}

function waitFor(video, event, timeout = 10000) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(fail, timeout);
        function finish() {
            clearTimeout(timer);
            video.removeEventListener(event, finish);
            video.removeEventListener('error', fail);
            resolve();
        }
        function fail() {
            reject(new Error('Unable to read this clip. Try an H.264 MP4.'));
            finish();
        }
        video.addEventListener(event, finish);
        video.addEventListener('error', fail);
    });
}

async function compressVideo(video) {
    const mimeType = 'video/mp4;codecs=avc1.42E01E,mp4a.40.2';
    if (video.duration > 60 || !window.MediaRecorder?.isTypeSupported(mimeType) || !video.captureStream) {
        throw new Error(tooBig);
    }
    const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
    const surface = canvas(2 * Math.ceil(video.videoWidth * scale / 2), 2 * Math.ceil(video.videoHeight * scale / 2));
    const context = surface.getContext('2d');
    const stream = surface.captureStream(24);
    const source = video.captureStream();
    for (const track of source.getAudioTracks()) stream.addTrack(track);
    let recorder, tick;
    try {
        const rate = Math.min(1800000, Math.floor(limit * 7 / video.duration) - 96000);
        recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: rate, audioBitsPerSecond: 96000 });
        const chunks = [];
        recorder.ondataavailable = e => chunks.push(e.data);
        const paint = () => context.drawImage(video, 0, 0, surface.width, surface.height);
        paint();
        tick = setInterval(paint, 1000 / 24);
        recorder.start(1000);
        await video.play();
        await waitFor(video, 'ended', 10000 + video.duration * 1500);
        await new Promise((resolve, reject) => {
            recorder.onstop = resolve;
            recorder.onerror = reject;
            recorder.stop();
        });
        const result = new Blob(chunks, { type: 'video/mp4' });
        const check = document.createElement('video');
        const output = URL.createObjectURL(result);
        try {
            const loaded = waitFor(check, 'loadeddata');
            check.src = output;
            await loaded;
            const tracks = check.captureStream().getAudioTracks();
            if (!check.videoWidth || !Number.isFinite(check.duration) ||
                Math.abs(check.duration - video.duration) > 0.5 ||
                (stream.getAudioTracks().length && !tracks.length)) {
                throw new Error('Compression lost video or sound. Try a smaller MP4.');
            }
        } finally {
            check.removeAttribute('src');
            check.load();
            URL.revokeObjectURL(output);
        }
        return result;
    } finally {
        clearInterval(tick);
        if (recorder?.state === 'recording') recorder.stop();
        for (const track of [...stream.getTracks(), ...source.getTracks()]) track.stop();
    }
}

async function prepareVideo(file, sheet) {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    const url = URL.createObjectURL(file);
    try {
        const loaded = waitFor(video, 'loadeddata');
        video.src = url;
        await loaded;
        if (!Number.isFinite(video.duration) || !video.videoWidth) throw new Error('Invalid video.');
        for (let i = 0; i < 12; i++) {
            if (i) {
                const seek = waitFor(video, 'seeked');
                video.currentTime = Math.min(video.duration, 2) * i / 12;
                await seek;
            }
            drawTile(sheet, video, i, video.videoWidth, video.videoHeight);
        }
        if (file.size <= limit) return file;
        const start = waitFor(video, 'seeked');
        video.currentTime = 0;
        await start;
        return await compressVideo(video);
    } finally {
        video.pause();
        video.removeAttribute('src');
        video.load();
        URL.revokeObjectURL(url);
    }
}

export async function prepareClip(file) {
    if (file.size > 64 * 1024 * 1024) throw new Error('Choose a clip under 64 MB to compress.');
    const sheet = canvas(720, 360);
    const gif = file.type === 'image/gif' || /\.gif$/i.test(file.name);
    const clip = gif ? await prepareGif(file, sheet) : await prepareVideo(file, sheet);
    const preview = await encode(sheet, 'image/jpeg', 0.68);
    if (!clip.size || clip.size > limit || preview.size > 200 * 1024) throw new Error(tooBig);
    return { clip, preview };
}
