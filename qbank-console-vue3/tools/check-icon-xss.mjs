import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><div id="app"></div>', { url: 'http://localhost/' })
for (const key of ['window', 'document', 'navigator', 'Element', 'HTMLElement', 'SVGElement', 'Node']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
}
const vue = await import('vue')
const { createServer } = await import('vite')
const { parse, compileScript, compileTemplate } = await import('@vue/compiler-sfc')
const { iconShapes } = await import('../src/components/iconShapes.js')
const { ICO } = await import('../src/data/mock.js')
const { ACI, TFA_ICON } = await import('../src/data/account.js')
for (const [name, value] of Object.entries({ ...ICO, ...ACI, ...TFA_ICON })) {
  assert.ok(iconShapes(value).length, `existing icon ${name} must render`)
}
for (const payload of [
  '<script>alert(1)</script>',
  '<path d="M0 0" onload="alert(1)"/>',
  '<path d="M0 0"/><image href="https://example.test/evil"/>',
  '<path d="M0 0"/><foreignObject/>',
  'M0 0" onload="alert(1)',
  '<circle cx="1" cy="1" r="1"/><path d="M0 0"/>trailing',
]) assert.deepEqual(iconShapes(payload), [], `reject ${payload}`)
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
let app
try {
  const { default: Ico } = await server.ssrLoadModule('/src/components/Ico.vue')
  const source = readFileSync('src/components/Ico.vue', 'utf8')
  const { descriptor } = parse(source)
  const script = compileScript(descriptor, { id: 'icon-test' })
  const compiled = compileTemplate({ source: descriptor.template.content, filename: 'Ico.vue', id: 'icon-test', compilerOptions: { mode: 'function', bindingMetadata: script.bindings } })
  assert.deepEqual(compiled.errors, [])
  Ico.render = new Function('Vue', compiled.code)(vue)
  const d = vue.ref(ICO.dash)
  app = vue.createApp({ render: () => vue.h(Ico, { d: d.value }) })
  app.provide(vue.ssrContextKey, { modules: new Set() })
  app.mount('#app')
  assert.equal(document.querySelectorAll('svg rect').length, 4)
  assert.equal(document.querySelector('svg rect').namespaceURI, 'http://www.w3.org/2000/svg')
  d.value = '<path d="M0 0" onload="alert(1)"/>'
  await vue.nextTick()
  assert.equal(document.querySelector('svg').children.length, 0)
  console.log('SVG icon geometry renders, unsafe markup/attributes rejected')
} finally {
  app?.unmount()
  await server.close()
  dom.window.close()
}
