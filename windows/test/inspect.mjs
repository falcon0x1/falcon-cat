// Asks a running page, over WebView2's debugging port, what it thinks it is showing.
const pages = await (await fetch('http://127.0.0.1:9222/json')).json();
const ws = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl);
await new Promise(done => ws.addEventListener('open', done));
const expression = `(async () => {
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
ws.addEventListener('message', ({data}) => {
    const {result, exceptionDetails} = JSON.parse(data).result;
    console.log(exceptionDetails ? JSON.stringify(exceptionDetails) : result.value);
    process.exit(0);
});
ws.send(JSON.stringify({id: 1, method: 'Runtime.evaluate', params: {expression, awaitPromise: true}}));
setTimeout(() => { console.log('no answer'); process.exit(1); }, 10000);
