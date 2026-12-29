// لكل بوت (الأساسي وكل بوت منصّب) سجلاته وإعدادات مجموعاته الخاصة. صلاحيات المطورين تبقى مشتركة.
import fs from 'fs';
import path from 'path';
import { AsyncLocalStorage } from 'async_hooks';

const botScope = new AsyncLocalStorage();
const bots = new Set(['']);   // '' = البوت الأساسي

export const botId = () => botScope.getStore() || '';
export const runAsBot = (id, fn) => { bots.add(id || ''); return botScope.run(id || '', fn); };
export const eachBot = (fn) => { for (const id of bots) botScope.run(id, fn); };

// البوت الأساسي يبقى على ملفاته الحالية، وكل بوت منصّب في bot_records/<رقمه>/
export function botFile(file) {
    if (!botId()) return file;
    const target = path.join('bot_records', botId(), file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    return target;
}

// كائن يظهر للكود كأنه واحد، ولكل بوت نسخته المستقلة منه
export function perBot(load, shape = {}) {
    const copies = new Map();
    const current = () => {
        if (!copies.has(botId())) copies.set(botId(), load());
        return copies.get(botId());
    };
    return new Proxy(shape, {
        get: (_, k) => Reflect.get(current(), k),
        set: (_, k, v) => Reflect.set(current(), k, v),
        has: (_, k) => Reflect.has(current(), k),
        deleteProperty: (_, k) => Reflect.deleteProperty(current(), k),
        defineProperty: (_, k, d) => Reflect.defineProperty(current(), k, d),
        ownKeys: () => Reflect.ownKeys(current()),
        getOwnPropertyDescriptor: (_, k) => Reflect.getOwnPropertyDescriptor(current(), k)
    });
}

export function readRecord(file, fallback = {}) {
    try { const d = JSON.parse(fs.readFileSync(botFile(file), 'utf8')); return d && typeof d === 'object' ? d : fallback; }
    catch (e) {
        if (e.code !== 'ENOENT') { console.error('تعذرت قراءة السجل:', botFile(file), e?.message || e); try { fs.copyFileSync(botFile(file), botFile(file) + '.bak'); } catch (err) {} }
        return fallback;
    }
}
