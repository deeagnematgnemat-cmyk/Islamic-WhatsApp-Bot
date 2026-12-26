// طابور للعمليات الثقيلة (ffmpeg وغيرها) حتى لا تستهلك ذاكرة السيرفر دفعة واحدة
export function limiter(max) {
    let active = 0;
    const waiting = [];
    const next = () => {
        if (active >= max || !waiting.length) return;
        active++;
        const { task, resolve, reject } = waiting.shift();
        Promise.resolve().then(task).then(resolve, reject).finally(() => { active--; next(); });
    };
    return (task) => new Promise((resolve, reject) => { waiting.push({ task, resolve, reject }); next(); });
}
export const heavy = limiter(2);
