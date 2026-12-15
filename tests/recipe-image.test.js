import test from 'node:test';
import assert from 'node:assert/strict';
import {recipeImage} from '../recipes.js';

test('recipe pictures keep web addresses and uploaded JPEG, PNG or WebP photos',()=>{
 assert.equal(recipeImage('https://upload.wikimedia.org/a.jpg'),'https://upload.wikimedia.org/a.jpg');
 for(const type of ['jpeg','png','webp'])assert.equal(recipeImage(`data:image/${type};base64,AAAA`),`data:image/${type};base64,AAAA`);
 assert.equal(recipeImage(undefined),'');
});

test('recipe pictures reject other data and oversized photos',()=>{
 assert.equal(recipeImage('data:text/html;base64,PHNjcmlwdD4='),'');
 assert.equal(recipeImage('data:image/svg+xml;base64,PHN2Zz4='),'');
 assert.equal(recipeImage('data:image/jpeg;base64,AA AA'),'');
 assert.equal(recipeImage('data:image/jpeg;base64,'+'A'.repeat(200001)),'');
});
