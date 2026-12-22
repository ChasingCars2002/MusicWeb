// Read-only check. Supply a public table name and a column after reviewing the schema.
import {createClient} from '@supabase/supabase-js';
const {NEXT_PUBLIC_SUPABASE_URL:url,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:publishable}=process.env;
if(!url||!publishable)throw Error("Missing Supabase URL or publishable key");
const [table,column]=process.argv.slice(2);
if(!table){
 const res=await fetch(url+'/rest/v1/',{headers:{apikey:publishable,Accept:'application/openapi+json'},signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw Error('Schema request failed with status '+res.status);
 const schema=await res.json();
 console.log('Publicly visible tables and views',Object.keys(schema.definitions||{}));
 console.log('An empty result does not prove the database is empty. Check with authenticated management access.');
}else{
 if(![table,column].every(s=>/^[a-z_][a-z0-9_]*$/i.test(s||'')))throw Error("Provide a table name and column");
 const db=createClient(url,publishable,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await db.from(table).select(column).limit(3);
 if(error)throw Error(error.message);
 console.log('Rows read',data.length);
 if(table==='todos'&&column==='title')console.log('Test row found',data.some(row=>row.title==='OffShuffle connected'));
}
