import {failure,guard,hostedMode} from './_lib/google.js';
import {verifiedHearthUser} from './_lib/hosted-auth.js';
import {fetchPublicRecipePage} from './_lib/public-recipe-page.js';
import {extractRecipe} from './_lib/recipe-import.js';
import foodLookup from './_lib/food-lookup.js';

export default async function handler(req,res){
 if(req.query?.hearthFoodLookup==='1')return foodLookup(req,res);
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Vary','Authorization');
 if(req.method!=='POST'){
  res.setHeader('Allow','POST');
  return res.status(405).json({error:'Method not allowed.'});
 }
 try{
  // Same-origin browser requests also work on preview hosts.
  if(req.headers['sec-fetch-site']!=='same-origin')guard(req,res);
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')){
   throw failure('Send the recipe link from the import form.',415);
  }
  // The hosted app only fetches pages for signed-in Hearth accounts.
  if(hostedMode()){
   let user;
   try{user=await verifiedHearthUser(req);}
   catch{throw failure('Could not verify your Hearth account. Try again.',503);}
   if(!user)throw failure('Sign in to Hearth to import recipes from links.',401);
  }
  const {html,sourceUrl}=await fetchPublicRecipePage(req.body?.url);
  return res.status(200).json({...extractRecipe(html),sourceUrl});
 }catch(error){
  return res.status(error.status||500).json({error:error.status?error.message:'Recipe import failed. Try again.'});
 }
}
