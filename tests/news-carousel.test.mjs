import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const context=vm.createContext({URL,Intl,Date});
vm.runInContext(readFileSync(new URL('../site/news-carousel.js',import.meta.url),'utf8'),context);
const {validate,matches}=context.SBCNewsCarousel;
const sources=[{id:'dartsnerd',format:'Média',url:'https://www.darts-nerd.com/fr'}];
const item={title:'Résultats du championnat',url:'https://www.darts-nerd.com/fr/news/resultats',image:'javascript:alert(1)'};
const payload=items=>({schema:1,generatedAt:'2026-12-16T22:00:00Z',sources:[{id:'dartsnerd',items}]});
test('Les liens restent chez le bon éditeur et les images dangereuses sont écartées',()=>{
 const rows=validate(payload([item,{...item,url:'https://evil.test/article'},item]),sources);
 assert.equal(rows[0].items.length,1);assert.equal(rows[0].items[0].image,null);
});
test('Un catalogue incomplet ou trop grand est rejeté',()=>{
 assert.throws(()=>validate({schema:1,sources:[]},sources));
 assert.throws(()=>validate(payload(Array(11).fill(item)),sources));
});
test('Le filtre média garde Darts Nerd et DartsNews, indépendamment des disciplines',()=>{
 assert.equal(matches(sources[0],'Média',[]),true);
 assert.equal(matches(sources[0],'Acier',['Acier']),false);
 assert.equal(matches({format:'Soft-tip'},'Tout',['Acier']),false);
 assert.equal(matches({format:'Soft-tip'},'Soft-tip',['Soft-tip']),true);
});
