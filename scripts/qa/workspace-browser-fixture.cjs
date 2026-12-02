// Compile the workspace with the same global PostCSS configuration as the app.
// esbuild must also produce the CSS module class mapping used by the client bundle.
const {readFile} = require('node:fs/promises');
const {createRequire} = require('node:module');
const {join} = require('node:path');
const {pathToFileURL} = require('node:url');

async function buildWorkspaceFixture(root, source) {
    const fromApp = createRequire(join(root,'package.json'));
    const esbuild = createRequire(fromApp.resolve('vite'))('esbuild');
    const tailwind = fromApp('@tailwindcss/postcss');
    const postcss = createRequire(fromApp.resolve('@tailwindcss/postcss'))('postcss');
    const {default: config} = await import(pathToFileURL(join(root,'postcss.config.mjs')).href);
    const globals = join(root,'app/globals.css');
    const [globalStyles, bundle] = await Promise.all([
        readFile(globals,'utf8').then(styles => postcss([
            tailwind({base:root, optimize:true, ...config.plugins['@tailwindcss/postcss']}),
        ]).process(styles,{from:globals})),
        esbuild.build({
            stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,jsx:'automatic',
            write:false,outfile:'ui.js',format:'iife',tsconfig:join(root,'tsconfig.json'),
            loader:{'.module.css':'local-css'},define:{'process.env.NODE_ENV':'"production"'},
        }),
    ]);
    return {
        js:bundle.outputFiles.find(file=>file.path.endsWith('.js')).text,
        css:globalStyles.css+'\n'+bundle.outputFiles.find(file=>file.path.endsWith('.css')).text,
    };
}
// The production UI verifies the server score before enabling Confirm.
function quoteEvidence(jointHits=19,cases=20) {
    const {copperConfidence}=require('../../lib/core/copper-confidence.ts');
    const studyCount=300,studyHits=Math.floor(studyCount*jointHits/cases);
    return {days:15,jointHits,cases,...copperConfidence(jointHits,cases,{count:studyCount,jointHits:studyHits})};
}
module.exports = {buildWorkspaceFixture,quoteEvidence};
