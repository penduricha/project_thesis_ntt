// Targeted AMD build when the full Moodle Grunt toolchain is unavailable.
// Install @babel/core@7.17.5, @babel/preset-env@7.16.11 and terser@5.51.4 in a
// separate directory and point NODE_PATH at its node_modules. Moodle's Grunt
// build remains the canonical build when the full toolchain is available.
const fs = require('node:fs');
const path = require('node:path');
const babel = require('@babel/core');
const terser = require('terser');
const dir = path.resolve(__dirname, '../../php_moodle_503/moodle-latest-503/moodle/public/local/nttchat/amd');

(async() => {
    for (const name of ['groups', 'chat']) {
        const source = fs.readFileSync(`${dir}/src/${name}.js`, 'utf8');
        const result = babel.transformSync(source, {
            filename: `${name}.js`, sourceFileName: `../src/${name}.js`, sourceMaps: true,
            moduleIds: true, moduleId: `local_nttchat/${name}`,
            presets: [[require('@babel/preset-env'), {
                modules: 'amd', targets: {chrome: '93', firefox: '95', safari: '13.1', ios: '12.2'},
            }]],
        });
        const min = await terser.minify(result.code, {
            sourceMap: {content: result.map, filename: `${name}.min.js`, url: `${name}.min.js.map`},
        });
        fs.writeFileSync(`${dir}/build/${name}.min.js`, `${min.code}\n`);
        fs.writeFileSync(`${dir}/build/${name}.min.js.map`, min.map);
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
