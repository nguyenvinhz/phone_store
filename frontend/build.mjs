import {cpSync} from 'node:fs'
import {build, context} from 'esbuild'
cpSync('public', 'dist', {recursive:true})
const options = {
  entryPoints:['src/main.jsx'], bundle:true, outdir:'dist', external:['/*.png','/*.webp'], minify:true,
  jsx:'automatic', define:{'process.env.NODE_ENV':'"production"'},
  legalComments:'linked', target:['es2020']
}
if(process.argv.includes('--watch')) await (await context(options)).watch()
else await build(options)
