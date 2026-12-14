import {neon} from './neon.mjs'
// Neon runs the batch atomically. Existing sales tables abort the transaction.
const statements=[
"SELECT 1 / ((current_setting('neon.branch_id')='REPLACE_WITH_BRANCH_ID' AND current_setting('neon.project_id')='REPLACE_WITH_PROJECT_ID')::int)",
`CREATE TABLE public.sales (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 sold_at date NOT NULL, amount numeric(12,2) NOT NULL CHECK(amount>0),
 region text NOT NULL, product text NOT NULL, rep text NOT NULL,
 customer text NOT NULL, channel text NOT NULL)`,
"COMMENT ON TABLE public.sales IS 'Synthetic orders for Relay demonstration. Amount in USD.'",
`INSERT INTO public.sales(sold_at,amount,region,product,rep,customer,channel)
SELECT current_date-floor(random()*730)::int,
 round(((array[49,149,599])[tier]*(1+floor(random()*12))*(1-random()*0.15))::numeric,2),
 (array['East','West','North','South'])[1+floor(random()*4)::int],
 (array['Starter','Pro','Enterprise'])[tier],
 (array['Ava','Jo','Eli','Sam','Ben','Mia','Kai','Leo'])[1+floor(random()*8)::int],
 'Account '||(1000+floor(random()*2400)::int),
 (array['Direct','Partner','Online'])[1+floor(random()*3)::int]
FROM (SELECT 1+floor(power(random(),1.6)*3)::int tier FROM generate_series(1,10000)) orders`,
'CREATE INDEX sales_sold_at_idx ON public.sales(sold_at)',
'SELECT count(*) AS orders,min(sold_at),max(sold_at) FROM public.sales']
const data=await neon({queries:statements.map(query=>({query,params:[]}))})
console.log(data.results.at(-1).rows)
