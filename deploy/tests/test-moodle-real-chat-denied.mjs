// Disposable CI user: admin recipient is restricted to contacts, the two users are not contacts or course peers.
import assert from 'node:assert/strict';
const {direct} = JSON.parse(process.env.MOODLE_CI_CHAT_FIXTURE);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE);
const browser = await chromium.launch({headless: true, executablePath: process.env.CHROMIUM_PATH, args:['--no-sandbox']});
try {
    const page = await browser.newPage();
    const chatURL = `http://moodle.local:8001/local/nttchat/chat.php?id=${direct}`;
    await page.goto(chatURL);
    for (let attempt = 0; attempt < 3 && page.url().includes('/login/'); attempt++) {
        await page.locator('input[name=username]').fill('ci_chat_user');
        await page.locator('input[name=password]').fill('Ci-only-Chat123!');
        await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}), page.locator('#loginbtn').click()]);
        if (page.url().includes('/login/') && attempt < 2) await page.goto(chatURL);
    }
    assert(!page.url().includes('/login/'), 'CI user login');
    await page.goto(chatURL);
    await page.locator('[data-region="send-permission"]:visible').waitFor();
    assert(await page.locator('[data-region=input]').isDisabled(), 'Moodle permission disables composer');
    assert(await page.locator('[data-region=send]').isDisabled(), 'send button should be disabled');
    const result = await page.evaluate(async (id) => {
        return await new Promise((resolve, reject) => window.require(['core/ajax'], (Ajax) => {
            Ajax.call([{methodname:'core_message_send_messages_to_conversation',
                args:{conversationid:id,messages:[{text:'must not be sent',textformat:0}]}}])[0]
                .then(() => resolve('allowed'), error => resolve(error.message)).catch(reject);
        }, reject));
    }, direct);
    assert.match(result, /cannot send a message to conversation/, 'core must enforce denied permission');
    assert.equal(await page.locator('.nttchat-bubble').filter({hasText:'must not be sent'}).count(), 0);
    console.log('PASS: real Moodle denies non-contact; UI disables send and core still enforces privacy');
} catch (error) {
    console.error(`REAL CHAT DENIED TEST: ${error.message}`);
    process.exitCode = 1;
} finally { await browser.close(); }
