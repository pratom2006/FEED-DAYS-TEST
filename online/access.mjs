// Server transport policy only. Never import this module in the Pages bundle.
import {timingSafeEqual} from 'node:crypto';
import {resolve} from 'node:path';

export function serverConfig(env=process.env){
 const hosted=env.NODE_ENV==='production'||Boolean(env.RAILWAY_ENVIRONMENT_ID||env.FD_TEST_INVITE)||
   !['localhost','127.0.0.1','::1'].includes(env.HOST||'127.0.0.1');
 const port=Number(env.PORT||(hosted?8080:3000));
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
 if(!hosted)return {host:env.HOST||'127.0.0.1',port,path:env.DB_PATH||'feed-days.sqlite'};
 const invite=env.FD_TEST_INVITE;
 if(typeof invite!=='string'||!/^[!-~]{16,128}$/.test(invite))
   throw Error('Set FD_TEST_INVITE to 16–128 visible ASCII characters');
 let url;
 try{url=new URL(env.PUBLIC_ORIGIN)}catch{throw Error('Set PUBLIC_ORIGIN to the HTTPS origin of the game')}
 if(url.protocol!=='https:'||url.href!==url.origin+'/')throw Error('PUBLIC_ORIGIN must be an HTTPS origin without a path');
 const path=resolve(env.DB_PATH||'/data/feed-days.sqlite');
 if(!path.startsWith('/data/'))throw Error('DB_PATH must be on the /data volume');
 return {host:env.HOST||'0.0.0.0',port,path,access:{invite,origin:url.origin}};
}
export function allowedRequest(req,access){
 if(!access)return true;
 const origin=req.headers.origin,site=req.headers['sec-fetch-site'];
 // A browser may omit Origin on a same-origin GET. Non-browser requests
 // still need the same invite, account credentials or session token.
 if(origin!==undefined&&origin!==access.origin)return false;
 return !site||site==='same-origin'||site==='none';
}
export function inviteMatches(value,expected){
 if(typeof value!=='string')return false;
 const a=Buffer.from(value.trim()),b=Buffer.from(expected);
 return a.length===b.length&&timingSafeEqual(a,b);
}

export function applyHeaders(res,hosted){
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Referrer-Policy','same-origin');
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
 res.setHeader('Cross-Origin-Resource-Policy','same-origin');
 if(hosted)res.setHeader('X-Robots-Tag','noindex, nofollow');
}

export function authLimiter(hosted){
 const attempts=new Map();
 const over=(key,max,now)=>{
   let bucket=attempts.get(key);
   if(!bucket||bucket.until<=now)attempts.set(key,bucket={count:0,until:now+60000});
   return ++bucket.count>max;
 };
 return {
   cleanup(now){for(const [key,b] of attempts)if(now>=b.until)attempts.delete(key)},
   allow(req,login){
     const now=Date.now();
     // A reverse proxy can pool clients. Bound the entire process as well as
     // each peer and username. Do not take an IP from client-controlled headers.
     if(hosted&&over('total',48,now))return false;
     if(over('ip:'+req.socket.remoteAddress,20,now))return false;
     if(hosted&&typeof login==='string'&&login.length<=24&&over('login:'+login.toLowerCase(),8,now))return false;
     return true;
   }
 };
}
