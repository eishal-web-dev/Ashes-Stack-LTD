import {useEffect,useState} from 'react';
import { Link, useParams, Navigate } from 'react-router-dom';
import { ArrowUpRight, Image, CalendarDays } from 'lucide-react';
import Nav from '../components/Nav';
import Footer from '../components/Footer';
import { useSEO } from '../useSEO';
import { sessions, type Session } from './sessionsData';
import './sessions.css';

type PublishedCampaign={_id:string;title:string;description:string;category:string;date:string;role?:string;registrationUrl?:string;topics?:string;facts?:string;eventStatus?:string;images?:string[]};
function campaignSession(row:PublishedCampaign):Session{
 return {slug:'campaign-'+row._id,title:row.title,date:row.date,status:row.eventStatus||'Completed',role:row.role||'',category:row.category,description:row.description,topics:(row.topics||'').split(',').map(t=>t.trim()).filter(Boolean),facts:row.facts||'',article:[row.description,...(row.facts?[row.facts]:[])],registrationUrl:row.registrationUrl,images:row.images?.map((src,i)=>({src,alt:row.title+' — photo '+(i+1)}))};
}
function usePublishedSessions(id?:string){
 const [items,setItems]=useState<Session[]>([]),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
 useEffect(()=>{let active=true;setLoading(true);setItems([]);setFailed(false);fetch('/api/campaigns?mode=public-sessions'+(id?'&id='+encodeURIComponent(id):''),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Could not load sessions');return r.json();}).then(rows=>{if(!Array.isArray(rows))throw Error('Invalid response');if(active)setItems(rows.map(campaignSession));}).catch(()=>{if(active)setFailed(true);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[id]);
 return {items,loading,failed};
}

function Gallery({session,coverOnly=false}:{session:Session;coverOnly?:boolean}) {
  const [remote,setRemote]=useState<string[]>([]);
  useEffect(()=>{let active=true;setRemote([]);fetch(session.slug.startsWith('campaign-')?'/api/campaigns?mode=public-sessions&id='+encodeURIComponent(session.slug.slice(9)):'/api/campaigns?mode=session-media&slug='+encodeURIComponent(session.slug)).then(r=>r.ok?r.json():null).then(data=>{const images=Array.isArray(data)?data[0]?.images:data?.images;if(active&&Array.isArray(images))setRemote(images);}).catch(()=>{});return()=>{active=false;};},[session.slug]);
  const photos=remote.length?remote.map((src,i)=>({src,alt:session.title+' — photo '+(i+1)})):session.images||[];
  return <div className="session-gallery">{photos.length?(coverOnly?photos.slice(0,1):photos).map((img,i)=><img key={i} src={img.src} alt={img.alt} loading="lazy"/>):<div className="session-placeholder"><Image aria-hidden="true"/><span>Event photography coming soon</span></div>}</div>;
}
function excerpt(value:string){const clean=value.trim().replace(/\s+/g,' ');if(clean.length<=165)return clean;return clean.slice(0,165).replace(/\s+\S*$/,'').replace(/[,:;]$/,'')+'…';}
function displayDate(value:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return value;const date=new Date(value+'T00:00:00Z');return Number.isNaN(date.getTime())?value:new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(date);}
export function SessionCards({article=false}:{article?:boolean}){
 const {items,failed}=usePublishedSessions();
 return <>{failed&&<p>New sessions could not be loaded. Please refresh.</p>}{[...items,...sessions].map(s=><article className="blog-card session-card" key={s.slug}>
 <div className="blog-card-meta"><span>{s.status}</span><span>{s.category}</span></div>
 <Gallery session={s} coverOnly/>
 <h2><Link to={article?'/blog/session-'+s.slug:'/sessions/'+s.slug}>{s.title}</Link></h2>
 <p className="session-card-date">{displayDate(s.date)}{s.role?' · '+s.role:''}</p>
 <p className="session-card-excerpt">{excerpt(s.description)}</p>
 <div className="session-card-actions">{!article&&<Link className="blog-read" to={'/sessions/'+s.slug}>VIEW SESSION <ArrowUpRight/></Link>}<Link className={article?'blog-read':'session-secondary-link'} to={'/blog/session-'+s.slug}>READ ARTICLE {article&&<ArrowUpRight/>}</Link></div>
 </article>)}</>;
}
export default function SessionsPage(){
 useSEO({title:'Sessions & Workshops | Ashes Stack',description:'Explore founder-led learning, design workshops, community events and professional development.',path:'/sessions'});
 return <><Nav/><main className="blog-index"><header className="blog-hero"><p>ASHES · LEARNING & COMMUNITY</p><h1>Learn. Create.<br/><span>Build together.</span></h1><div className="blog-hero-bottom"><p>Explore workshops, community events and educational initiatives featuring Ashes Stack founder Eishal.</p><Link to="/blog">READ OUR BLOG <ArrowUpRight/></Link></div></header><section className="blog-grid" aria-label="Sessions and workshops"><SessionCards/></section></main><Footer/></>;
}
export function SessionDetail({article=false}:{article?:boolean}){
 const {slug=''}=useParams();
 const key=article?slug.replace(/^session-/,''):slug;
 const dynamic=/^campaign-[a-f0-9]{24}$/i.test(key);
 const {items,loading,failed}=usePublishedSessions(dynamic?key.slice(9):undefined);
 const s=dynamic?items.find(item=>item.slug===key):sessions.find(item=>item.slug===key);
 const path=article?'/blog/'+slug:'/sessions/'+slug;
 useSEO({title:(s?.title||'Sessions')+(article?' — Community journal':'')+' | Ashes Stack',description:s?.description||'Explore Ashes Stack sessions.',path});
 if(dynamic&&loading)return <main className="blog-post">Loading session…</main>;
 if(dynamic&&failed)return <main className="blog-post">Session could not be loaded. Please refresh.</main>;
 if(!s)return <Navigate to={article?'/blog':'/sessions'} replace/>;
 return <><Nav/><main className="blog-post session-detail"><article><Link className="blog-back" to={article?'/blog':'/sessions'}>← {article?'ALL ARTICLES':'ALL SESSIONS'}</Link><header><div className="blog-post-meta"><span>{s.category}</span><span>{s.status}</span><span>{displayDate(s.date)}</span></div><h1>{s.title}</h1><p>{excerpt(s.description)}</p></header><Gallery session={s}/><div className="blog-content"><section><h2>{article?'Community journal':'About the session'}</h2>{article?s.article.map(p=><p key={p}>{p}</p>):<><p>{s.description}</p><p><CalendarDays size={18}/> {displayDate(s.date)} · {s.role}</p><p>{s.facts}</p><h2>Topics</h2><ul>{s.topics.map(t=><li key={t}>{t}</li>)}</ul></>}</section><section><h2>Registration</h2>{s.registrationUrl?<a className="blog-primary-cta" href={s.registrationUrl} target="_blank" rel="noreferrer">{s.status==='Completed'?'Original event listing':'Register for this session'} <ArrowUpRight/></a>:<p>{s.status==='Completed'?'This event has ended. Original registration link is not yet available in this archive.':'Registration details will be published once confirmed.'}</p>}<Link className="blog-read" to={article?'/sessions/'+s.slug:'/blog/session-'+s.slug}>{article?'VIEW SESSION DETAILS':'READ THE EVENT ARTICLE'} <ArrowUpRight/></Link></section></div></article></main><Footer/></>;
}
