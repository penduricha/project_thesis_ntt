// Real Moodle: disposable users/conversations provided by ci_moodle_compose_smoke.sh, no production data.
import assert from 'node:assert/strict';
for (const key of ['PLAYWRIGHT_MODULE', 'CHROMIUM_PATH', 'MOODLE_CI_CHAT_FIXTURE']) {
    if (!process.env[key]) throw new Error(`Set ${key}`);
}
const {direct, group} = JSON.parse(process.env.MOODLE_CI_CHAT_FIXTURE);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH, args:['--no-sandbox']});
try {
    const origin = 'http://moodle.local:8001';
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    async function login(user, password, id) {
        const chatURL = `${origin}/local/nttchat/chat.php?id=${id}`;
        await page.goto(chatURL);
        for (let attempt = 0; attempt < 3 && page.url().includes('/login/'); attempt++) {
            await page.locator('input[name=username]').fill(user);
            await page.locator('input[name=password]').fill(password);
            await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}), page.locator('#loginbtn').click()]);
            if (page.url().includes('/login/') && attempt < 2) await page.goto(chatURL);
        }
        if (page.url().includes('/login/')) {
            const text = (await page.locator('.alert-danger, .loginerrors').allTextContents()).join(' ').trim();
            throw new Error(`CI login failed for ${user}: ${text || 'returned to login'}`);
        }
        await page.goto(`${origin}/local/nttchat/chat.php?id=${id}`);
        await page.locator('[data-region=conv]:not([hidden])').waitFor();
        await page.locator('[data-region=messages] .nttchat-msg').first().waitFor();
    }
    async function send(text, id) {
        assert.equal(await page.locator('[data-region=nttchat-app]').getAttribute('data-active-conversation'), String(id));
        await page.locator('[data-region=input]').fill(text);
        const responsePromise = page.waitForResponse(response => response.url().includes('core_message_send_messages_to_conversation'));
        await page.locator('[data-region=send]').click();
        const response = await responsePromise;
        const result = await response.json();
        assert(response.ok(), `HTTP send ${response.status()}`);
        assert(!result[0].error, `Moodle send error: ${JSON.stringify(result[0].exception || result[0])}`);
        await page.locator('.nttchat-msg:not(.is-sending):not(.is-failed) .nttchat-bubble').filter({hasText:text}).waitFor();
        assert.equal(await page.locator('.nttchat-msg.is-failed').count(), 0);
    }
    await login('admin', 'Ci-only-Admin123!', direct);
    await send('CI direct reply', direct);
    await page.goto(`${origin}/local/nttchat/chat.php?id=${group}`);
    await page.locator('[data-region=conv]:not([hidden])').waitFor();
    await page.locator('[data-region=messages] .nttchat-msg').first().waitFor();
    await send('CI group reply', group);
    await page.context().clearCookies();
    await login('ci_chat_user', 'Ci-only-Chat123!', direct);
    await page.locator('.nttchat-bubble').filter({hasText:'CI direct reply'}).waitFor();
    await send('CI user reply', direct);
    await page.goto(`${origin}/local/nttchat/chat.php?id=${group}`);
    await page.locator('.nttchat-bubble').filter({hasText:'CI group reply'}).waitFor();
    await send('CI user group reply', group);
    assert.deepEqual(errors, [], 'browser page errors');
    console.log('PASS: real Moodle direct/group chat send, receive, reload and browser errors');
} catch (error) {
    console.error(`REAL CHAT ALLOWED TEST: ${error.message}`);
    process.exitCode = 1;
} finally { await browser.close(); }
