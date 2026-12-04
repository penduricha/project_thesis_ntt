// Browser check against mock HTTP only: no Spring, database or model.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
if (!process.env.PLAYWRIGHT_MODULE || !process.env.CHROMIUM_PATH) throw new Error('Set PLAYWRIGHT_MODULE and CHROMIUM_PATH');
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const html = await readFile('server-ai-worker/src/main/resources/static/demo-eval.html','utf8');
let added = false, runBody = null;
const server = createServer(async(req,res) => {
    const path = new URL(req.url,'http://localhost').pathname;
    if (path === '/') {res.writeHead(200, {'content-type':'text/html; charset=utf-8'});return res.end(html);}
    let data;
    if (path.endsWith('/questions/summary')) data = {total:added?3000:1000, adversarialTotal:added?2000:0,byLabel:{none:added?350:250},byDomain:{ADVMATH:added?2000:0},byDomainLabel:[]};
    else if (path.endsWith('/seed/adversarial')) {data={loaded:added?0:2000,total:2000};added=true;}
    else if (path.endsWith('/questions')) data={content:[],totalPages:0,totalElements:0};
    else if (path.endsWith('/runs') && req.method === 'POST') {let body='';for await(const chunk of req) body+=chunk;runBody=JSON.parse(body);data={runId:1,status:'running',mode:runBody.mode,totalQuestions:2000};}
    else if (path.endsWith('/runs')) data=[];
    else if (path.endsWith('/runs/1')) data={runId:1,status:'running',mode:'rule',totalQuestions:2000,processedCount:0,correctCount:0,errorCount:0};
    else data={};
    res.writeHead(200, {'content-type':'application/json'});res.end(JSON.stringify(data));
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
try {
    const page=await browser.newPage(); const errors=[]; page.on('pageerror',error=>errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.locator('#server-status[data-kind=ok]').waitFor();
    await page.locator('#btn-add-adversarial').click();
    await page.waitForFunction(()=>document.querySelector('#global-banner').textContent.includes('2000'));
    assert.equal(await page.locator('#run-dataset').inputValue(),'adversarial');
    assert.equal(await page.locator('#run-limit').inputValue(),'all');
    await page.locator('#btn-start').click();
    await page.waitForFunction(()=>document.querySelector('#btn-stop').disabled === false);
    assert.deepEqual(runBody,{mode:'rule',limit:null,dataset:'adversarial'});
    assert.equal(await page.locator('#btn-add-adversarial').isDisabled(),true);
    assert.deepEqual(errors,[]);
    console.log('PASS: demo browser seed and adversarial run request with mock HTTP');
} finally {await browser.close();await new Promise(done=>server.close(done));}
