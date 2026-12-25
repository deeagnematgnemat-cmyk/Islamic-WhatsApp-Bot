// ============ gifform.js : صور الاستمارات (تُرسل كصورة بدون GIF) ============

export async function gifMedia(image) {
    return { image: typeof image === 'string' ? { url: image } : image };
}
