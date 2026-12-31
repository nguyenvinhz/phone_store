import {previews} from './phone-previews.mjs'
import {cpSync} from 'node:fs'
import {build, context} from 'esbuild'
cpSync('public', 'dist', {recursive:true})
cpSync('node_modules/@fontsource-variable/inter/LICENSE', 'dist/inter-license.txt')
const finishes=await previews()
const options = {
  loader:{'.woff2':'file'},
  entryPoints:['src/main.jsx'], bundle:true, outdir:'dist', external:['/*.png','/*.webp','/inventory-xlsx.js'], minify:true,
  jsx:'automatic', define:{__PHONE_PREVIEWS__:JSON.stringify(finishes),'process.env.NODE_ENV':'"production"'},
  legalComments:'linked', target:['es2020']
}
for(const config of [options,{...options,entryPoints:['src/inventory-xlsx.js'],format:'esm'}]){
  if(process.argv.includes('--watch')) await (await context(config)).watch()
  else await build(config)
}
