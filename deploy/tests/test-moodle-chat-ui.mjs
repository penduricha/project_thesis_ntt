// Browser regression of the deployed AMD modules, with mocked Moodle services (not a Moodle integration test).
// PLAYWRIGHT_MODULE and CHROMIUM_PATH point to locally installed Playwright/Chromium.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH']) {
    if (!process.env[key]) throw new Error(`Set ${key}`);
}
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const plugin = 'php_moodle_503/moodle-latest-503/moodle/public/local/nttchat';
const groups = await readFile(`${plugin}/amd/build/groups.min.js`, 'utf8');
const chat = await readFile(`${plugin}/amd/build/chat.min.js`, 'utf8');
let template = await readFile(`${plugin}/templates/chat.mustache`, 'utf8');
template = template.replace(/{{![\s\S]*?}}/g, '').replace(/{{#str}}(.*?),.*?{{\/str}}/g, '$1')
    .replace(/{{userid}}/g, '1').replace(/{{groupsurl}}/g, '#');
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox']});
try {
    const page = await browser.newPage();
    await page.setContent(`<div data-region="nttchat-page"><div data-region="selected"></div><div data-region="groups"></div>
      <p data-region="empty"></p><section><input data-region="search-input" data-search="direct"><ul data-region="search-results"></ul></section>
      <section><input data-region="search-input" data-search="create"><ul data-region="search-results"></ul></section>
      <input id="unrelated"></div>`);
    await page.evaluate(() => {
        window.pending = []; window.errors = []; window.renders = [];
        window.define = (name, deps, factory) => {
            const exports = {};
            const ajax = {call([req]) {
                if (req.methodname === 'local_nttchat_search_users') {
                    return [new Promise((resolve, reject) => window.pending.push({query: req.args.query, resolve, reject}))];
                }
                return [Promise.resolve({groups: []})];
            }};
            const templates = {
                renderForPromise: async(name, context) => {
                    if (!name.endsWith('user_results')) return {html: '', js: ''};
                    if (window.delayRender) return new Promise(resolve => window.renders.push({resolve, context}));
                    return {html: context.users.map(u => `<li>${u.fullname}</li>`).join(''), js: ''};
                }, replaceNodeContents: (target, html) => target.innerHTML = html,
            };
            factory(exports, ajax, {exception: e => window.errors.push(String(e))}, templates,
                {getString: async key => key}, {showConversation() {}, createConversationWithUser() {}});
            window.module = exports;
        };
    });
    await page.addScriptTag({content: groups});
    await page.evaluate(() => window.module.init());
    const direct = page.locator('[data-search=direct]');
    const create = page.locator('[data-search=create]');
    const directResults = page.locator('section').first().locator('ul');
    const createResults = page.locator('section').nth(1).locator('ul');
    await direct.fill('Alice');
    await page.waitForFunction(() => window.pending.length === 1);
    await direct.fill('Bob');
    await page.evaluate(() => window.pending[0].resolve({users: [{id: 1, fullname: 'Alice'}]}));
    assert.equal(await directResults.innerText(), '', 'old reply during debounce must not be displayed');
    await page.waitForFunction(() => window.pending.length === 2);
    await direct.fill('Carol');
    await page.waitForFunction(() => window.pending.length === 3);
    await page.evaluate(() => window.pending[2].resolve({users: [{id: 3, fullname: 'Carol'}]}));
    await page.waitForFunction(() => document.querySelector('section ul').textContent === 'Carol');
    await page.evaluate(() => window.pending[1].resolve({users: [{id: 2, fullname: 'Bob'}]}));
    assert.equal(await directResults.innerText(), 'Carol', 'out-of-order reply must not replace new results');
    await direct.fill('Dave');
    await page.waitForTimeout(100);
    await create.fill('Eve');
    await page.locator('#unrelated').fill('x');
    await page.waitForFunction(() => window.pending.length === 5);
    assert.deepEqual(await page.evaluate(() => window.pending.slice(3).map(p => p.query)), ['Dave', 'Eve']);
    await page.evaluate(() => {window.pending[3].resolve({users: [{id: 4, fullname: 'Dave'}]});
        window.pending[4].resolve({users: [{id: 5, fullname: 'Eve'}]});});
    await page.waitForFunction(() => document.querySelectorAll('section ul')[1].textContent === 'Eve');
    assert.equal(await directResults.innerText(), 'Dave');
    assert.equal(await createResults.innerText(), 'Eve');
    await page.evaluate(() => window.delayRender = true);
    await direct.fill('Fred'); await page.waitForFunction(() => window.pending.length === 6);
    await page.evaluate(() => window.pending[5].resolve({users: [{id: 6, fullname: 'Fred'}]}));
    await page.waitForFunction(() => window.renders.length === 1);
    await direct.fill('');
    await page.evaluate(() => window.renders[0].resolve({html: '<li>Fred</li>', js: ''}));
    assert.equal(await directResults.innerText(), '', 'late template render after clear must be ignored');
    assert.deepEqual(await page.evaluate(() => window.errors), []);

    await page.setContent(template);
    await page.evaluate(() => {
        window.requests = []; window.pickerPending = [];
        window.define = (name, deps, factory) => {
            const exports = {};
            const ajax = {call([req]) {
                window.requests.push(req);
                if (req.methodname === 'local_nttchat_search_users') {
                    return [new Promise(resolve => window.pickerPending.push({query: req.args.query, resolve}))];
                }
                if (req.methodname === 'core_message_get_conversation') return [Promise.resolve({cansendmessagetoconversation: !window.denySend})];
                if (req.methodname === 'core_message_get_conversation_messages') return [Promise.resolve({messages: [], members: []})];
                if (req.methodname === 'core_message_send_messages_to_conversation') {
                    if (!window.allowSend) return [Promise.reject({message: 'Permission denied <img src=x onerror=alert(1)>'})];
                    return [Promise.resolve([{id: 900, useridfrom: 1, text: req.args.messages[0].text, timecreated: 100}])];
                }
                if (req.methodname === 'core_message_get_conversations') {
                    const all = Array.from({length: 120}, (_, i) => ({id: i + 1, type: 1, name: `User ${i + 1}`, members: []}));
                    return [Promise.resolve({conversations: all.slice(req.args.limitfrom, req.args.limitfrom + req.args.limitnum)})];
                }
                return [Promise.resolve({groups: []})];
            }};
            factory(exports, ajax, {exception() {}}, {getStrings: async items => items.map(i => i.key === 'chatsendreason' ? 'Reason: {$a}' : i.key)},
                {onStatus() {}, getStatus: () => 'polling'}, {refreshUnread() {}});
            window.chat = exports;
        };
    });
    await page.addScriptTag({content: chat});
    await page.evaluate(() => window.chat.init({userid: 1, ws: false}));
    const tabs = page.getByRole('tab');
    assert.equal(await tabs.count(), 3);
    assert.equal(await page.locator('[data-region=list] .nttchat-item').count(), 100,
        'mock 120 conversations reveals current 100-item request limit; real Moodle still needs verification');
    assert.equal((await page.evaluate(() => window.requests[0].args)).limitnum, 100);
    await tabs.nth(0).focus(); await page.keyboard.press('ArrowRight');
    assert.equal(await tabs.nth(1).getAttribute('aria-selected'), 'true');
    assert.equal(await tabs.nth(0).getAttribute('tabindex'), '-1');
    assert.equal(await tabs.nth(1).getAttribute('tabindex'), '0');
    assert.equal(await page.locator('[role=tabpanel]').getAttribute('aria-labelledby'), 'nttchat-tab-direct');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'nttchat-tab-direct');
    await page.keyboard.press('End'); assert.equal(await tabs.nth(2).getAttribute('aria-selected'), 'true');
    await page.keyboard.press('Home'); assert.equal(await tabs.nth(0).getAttribute('aria-selected'), 'true');
    await page.keyboard.press('ArrowLeft'); assert.equal(await tabs.nth(2).getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('[data-action=jump]').getAttribute('aria-label'), 'chatjumplatest');
    await page.locator('[data-action=new-chat]').click();
    const picker = page.locator('dialog input[type=search]');
    await picker.fill('Alice'); await page.waitForFunction(() => window.pickerPending.length === 1);
    await picker.fill('Bob');
    await page.evaluate(() => window.pickerPending[0].resolve({users: [{id: 1, fullname: 'Alice'}]}));
    assert.equal(await page.locator('.nttchat-picker__results li').count(), 0, 'picker must invalidate before debounce');
    await page.waitForFunction(() => window.pickerPending.length === 2);
    await picker.fill('Carol'); await page.waitForFunction(() => window.pickerPending.length === 3);
    await page.evaluate(() => window.pickerPending[2].resolve({users: [{id: 3, fullname: 'Carol'}]}));
    await page.waitForFunction(() => document.querySelector('.nttchat-picker__results').textContent.includes('Carol'));
    await page.evaluate(() => window.pickerPending[1].resolve({users: [{id: 2, fullname: 'Bob'}]}));
    assert.match(await page.locator('.nttchat-picker__results').innerText(), /Carol/);
    assert.doesNotMatch(await page.locator('.nttchat-picker__results').innerText(), /Bob/);
    await page.locator('dialog').evaluate(el => el.close());
    await tabs.nth(0).click();
    await page.locator('.nttchat-item[data-id="1"]').click();
    await page.locator('[data-region=conv]:not([hidden])').waitFor();
    await page.locator('[data-region=input]').fill('Example message');
    await page.locator('[data-region=send]').click();
    const failed = page.locator('.nttchat-msg.is-failed');
    await failed.waitFor();
    assert.equal(await failed.locator('.nttchat-msg__error').textContent(), 'Reason: Permission denied <img src=x onerror=alert(1)>');
    assert.equal(await failed.locator('.nttchat-msg__error img').count(), 0, 'server errors must be rendered as text');
    await page.evaluate(() => {window.allowSend = true;});
    await failed.locator('[data-action=retry]').click();
    await page.locator('.nttchat-msg:not(.is-failed):not(.is-sending) .nttchat-bubble').filter({hasText: 'Example message'}).waitFor();
    assert.equal(await page.locator('.nttchat-msg.is-failed').count(), 0);
    await page.evaluate(() => {window.denySend = true;});
    await page.locator('.nttchat-item[data-id="2"]').click();
    await page.locator('[data-region=send-permission]:visible').waitFor();
    assert(await page.locator('[data-region=input]').isDisabled());
    assert(await page.locator('[data-region=send]').isDisabled());
    await page.evaluate(() => {window.denySend = false;});
    await page.locator('.nttchat-item[data-id="1"]').click();
    await page.locator('.nttchat-item[data-id="2"]').click();
    await page.locator('[data-region=input]:not(:disabled)').waitFor();
    assert(await page.locator('[data-region=send-permission]').isHidden());
    console.log('PASS: mocked send permission, error text, retry, search races and keyboard tabs');
} finally {
    await browser.close();
}
