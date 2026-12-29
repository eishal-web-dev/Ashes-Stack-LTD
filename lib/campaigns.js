import mongoose from 'mongoose';
import { dbConnect } from './mongodb.js';
import { getUserFromReq, portalIncidentLockdown } from './auth.js';
import User from '../models/User.js';
const schema = new mongoose.Schema({title:{type:String,required:true,maxlength:160},description:{type:String,maxlength:5000},category:{type:String,maxlength:80},date:String,status:{type:String,enum:['draft','published'],default:'draft'},images:[String],publishSession:{type:Boolean,default:false},role:{type:String,maxlength:120},registrationUrl:{type:String,maxlength:1000},topics:{type:String,maxlength:1000},facts:{type:String,maxlength:2000},eventStatus:{type:String,enum:['Completed','Planned'],default:'Completed'}}, {timestamps:true});
const Campaign=mongoose.models.Campaign||mongoose.model('Campaign',schema);
const sessionSlugs=new Set(['canva-101','canva-for-content-creators','canvathon-with-kehwa','canva-unlocked','branding-professional-portfolio']);
const mediaSchema=new mongoose.Schema({slug:{type:String,required:true,unique:true},images:[String],published:{type:Boolean,default:false}},{timestamps:true});
const SessionMedia=mongoose.models.SessionMedia||mongoose.model('SessionMedia',mediaSchema);
async function sessionMedia(req,res,admin){
  const slug=req.query.slug;
  if(typeof slug!=='string'||!sessionSlugs.has(slug))return res.status(400).json({error:'Invalid session'});
  if(req.method==='GET'){
    const privateView=req.query.private==='1';
    if(privateView&&!admin)return res.status(403).json({error:'Admin only'});
    const row=await SessionMedia.findOne(privateView?{slug}:{slug,published:true}).select('images published -_id').lean();
    return res.status(200).json(row||{images:[],published:false});
  }
  if(!admin)return res.status(403).json({error:'Admin only'});
  if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
  if(!String(req.headers['content-type']||'').startsWith('application/json'))return res.status(415).json({error:'JSON required'});
  const {images,published}=req.body||{};
  if(typeof published!=='boolean'||!Array.isArray(images)||images.length>8||images.some(i=>typeof i!=='string'||i.length>400000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(i)))return res.status(400).json({error:'Invalid images'});
  const row=await SessionMedia.findOneAndUpdate({slug},{$set:{images,published}},{upsert:true,new:true,runValidators:true}).select('images published -_id').lean();
  return res.status(200).json(row);
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  try {
    await dbConnect();
    const auth=await getUserFromReq(req);
    const admin=auth?.role==='admin' && mongoose.isValidObjectId(auth.id) && await User.exists({_id:auth.id,role:'admin'});
    if(req.query.mode==='public-sessions'&&req.method==='GET'){
      const filter={publishSession:true};
      if(req.query.id!==undefined){if(typeof req.query.id!=='string'||!/^[a-f0-9]{24}$/i.test(req.query.id))return res.status(400).json({error:'Invalid ID'});filter._id=req.query.id;}
      const rows=await Campaign.find(filter).select('title description category date role registrationUrl topics facts eventStatus'+(filter._id?' images':'')).sort({date:-1}).limit(filter._id?1:100).lean();
      return res.status(200).json(rows);
    }
    if(req.query.mode==='session-media')return await sessionMedia(req,res,admin);
    if(req.method==='GET'){
      if(!admin)return res.status(403).json({error:'Admin only'});
      return res.status(200).json(await Campaign.find().sort({createdAt:-1}).limit(50).lean());
    }
    if(!admin)return res.status(403).json({error:'Admin only'});
    if(req.method==='DELETE'){
      if(portalIncidentLockdown())return res.status(423).json({error:'Deletion paused to preserve incident evidence.'});
      if(!mongoose.isValidObjectId(req.query.id))return res.status(400).json({error:'Invalid ID'});
      await Campaign.deleteOne({_id:req.query.id});return res.status(200).json({ok:true});
    }
    if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
    if(!String(req.headers['content-type']||'').startsWith('application/json'))return res.status(415).json({error:'JSON required'});
    const {id,title,description,category,date,status,images}=req.body||{};
    if(typeof title!=='string'||!title.trim()||title.length>160||typeof description!=='string'||description.length>5000||typeof category!=='string'||category.length>80||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!['draft','published'].includes(status)||!Array.isArray(images)||images.length>8)return res.status(400).json({error:'Invalid campaign fields'});
    if(images.some(i=>typeof i!=='string'||i.length>400000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(i)))return res.status(400).json({error:'Use compressed JPEG images under 300 KB each'});
    const {publishSession,role,registrationUrl,topics,facts,eventStatus}=req.body;
    const fields={title:title.trim(),description,category,date,status,images};
    if(publishSession!==undefined){
      if(typeof publishSession!=='boolean'||typeof role!=='string'||role.length>120||typeof registrationUrl!=='string'||registrationUrl.length>1000||typeof topics!=='string'||topics.length>1000||typeof facts!=='string'||facts.length>2000||!['Completed','Planned'].includes(eventStatus))return res.status(400).json({error:'Invalid session fields'});
      if(registrationUrl&&!/^https:\/\/[^\s]+$/i.test(registrationUrl))return res.status(400).json({error:'Registration link must use HTTPS'});
      Object.assign(fields,{publishSession,role,registrationUrl,topics,facts,eventStatus});
    }
    if(id&&!mongoose.isValidObjectId(id))return res.status(400).json({error:'Invalid ID'});
    const row=id?await Campaign.findByIdAndUpdate(id,fields,{new:true,runValidators:true}):await Campaign.create(fields);
    if(!row)return res.status(404).json({error:'Campaign not found'});
    return res.status(200).json(row);
  } catch(e){console.error('Campaign request failed',e);return res.status(500).json({error:'Campaign request failed'});}
}
