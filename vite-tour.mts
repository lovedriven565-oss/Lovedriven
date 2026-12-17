import { createServer } from 'vite';
const server=await createServer({
  root:'/home/ubuntu/repos/Lovedriven',
  cacheDir:'node_modules/.vite-tour',
  server:{host:'127.0.0.1',port:3100,hmr:false,watch:null},logLevel:'error',
});
await server.listen();
console.log('vite tour server up');
