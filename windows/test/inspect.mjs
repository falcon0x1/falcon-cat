// Asks a running page, over WebView2's debugging port, what it thinks it is showing.
// With `box`: lets the cat do nothing but that, often, and waits until the box is on the screen.
// With `panel`: opens the settings panel and says where Marmalade is. With `title`: what the panel says now.
const pages = await (await fetch('http://127.0.0.1:9222/json')).json();
const mode = process.argv[2], isPanel = p => p.url.includes('panel.html');
const ws = new WebSocket(pages.find(p => p.type === 'page' && isPanel(p) === (mode === 'title')).webSocketDebuggerUrl);
await new Promise(done => ws.addEventListener('open', done));
const look = `(async () => {
    const c = document.getElementById('cat'), {data} = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    let inked = 0, frames = 0;
    for (let i = 3; i < data.length; i += 4)
        inked += data[i] > 200;
    const count = () => { frames++; requestAnimationFrame(count); };
    count();
    await new Promise(done => setTimeout(done, 1000));
    return JSON.stringify({state: document.visibilityState, w: innerWidth, h: innerHeight, scale: devicePixelRatio, frames, inked,
        style: c.getAttribute('style'), pointer: await window.__TAURI__.core.invoke('read_pointer')});
})()`;
// Settings only count from the next start of the page on.
const box = `(async () => {
    if (!sessionStorage.box) {
        sessionStorage.box = 1;
        localStorage.setItem('settings', JSON.stringify({spirit: 'crazy', surprises: ['box'], climbs: false}));
        location.reload();
        return 'again';
    }
    const front = document.getElementById('front');
    for (let i = 0; i < 1100 && front.style.visibility !== 'visible'; i++)
        await new Promise(done => setTimeout(done, 100));
    await new Promise(done => setTimeout(done, 3000));
    return front.style.visibility === 'visible' ? 'box ' + front.style.transform : 'no box ' + JSON.stringify(await window.__TAURI__.core.invoke('read_pointer'));
})()`;
const panel = `(async () => {
    const {core: {invoke}, event: {listen}} = window.__TAURI__;
    const seat = new Promise(done => listen('panel', ({payload}) => payload && done(payload)));
    await invoke('open_panel');
    const {x, y, width, height, room} = await seat;
    await new Promise(done => setTimeout(done, 4000));
    return JSON.stringify({x, y, width, height, room, scale: devicePixelRatio, cat: document.getElementById('cat').style.transform});
})()`;
const title = `(async () => {
    const {left, top, width, height} = document.querySelector('.cat[data-id=marmalade]').getBoundingClientRect();
    const home = document.getElementById('home'), fits = home.scrollHeight <= home.clientHeight && home.scrollWidth <= home.clientWidth;
    return document.getElementById('title').textContent + ' ' + Math.round((left + width / 2) * devicePixelRatio) + ' ' + Math.round((top + height / 2) * devicePixelRatio) + ' ' + (fits ? 'fits' : home.scrollHeight + '>' + home.clientHeight);
})()`;
const wanted = {box, panel, title}[mode] ?? look;
const ask = () => ws.send(JSON.stringify({id: 1, method: 'Runtime.evaluate', params: {expression: wanted, awaitPromise: true}}));
ws.addEventListener('message', ({data}) => {
    const {result, exceptionDetails} = JSON.parse(data).result ?? {result: {value: 'again'}};
    if (result.value === 'again') {
        setTimeout(ask, 3000);
        return;
    }
    console.log(exceptionDetails ? JSON.stringify(exceptionDetails) : result.value);
    process.exit(0);
});
ask();
setTimeout(() => { console.log('no answer'); process.exit(1); }, wanted === box ? 130000 : 10000);
