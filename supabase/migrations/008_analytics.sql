-- ════════════════════════════════════════════════════════════════════
-- LabelLens — 008_analytics.sql
-- Anonymous, aggregated view of what all users scan (analysts and admins
-- only): weekly volume and verdict mix, most common problems, most scanned
-- products. No user ids, names or notes leave the function.
-- ════════════════════════════════════════════════════════════════════

create or replace function public.analytics_overview(p_weeks int default 8)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare since timestamptz := date_trunc('week', now()) - make_interval(weeks => greatest(1, least(p_weeks, 52)) - 1);
        out jsonb;
begin
    if public.my_role() not in ('admin', 'analyst') then raise exception 'not allowed'; end if;
    select jsonb_build_object(
        'weeks', coalesce((
            select jsonb_agg(w order by w->>'week') from (
                select jsonb_build_object(
                    'week', to_char(date_trunc('week', created_at), 'YYYY-MM-DD'),
                    'scans', count(*),
                    'users', count(distinct added_by),
                    'pass', count(*) filter (where status = 'PASS'),
                    'warn', count(*) filter (where status = 'WARN'),
                    'fail', count(*) filter (where status = 'FAIL')) w
                from public.program_items where created_at >= since
                group by date_trunc('week', created_at)) x), '[]'::jsonb),
        'problems', coalesce((
            select jsonb_agg(jsonb_build_object('rule', rule, 'count', n) order by n desc) from (
                select r->>'ruleId' rule, count(*) n
                from public.program_items i, jsonb_array_elements(coalesce(i.scan->'triggeredRules', '[]'::jsonb)) r
                where i.created_at >= since and r->>'severity' in ('WARN', 'FAIL')
                group by 1 order by 2 desc limit 10) x), '[]'::jsonb),
        'products', coalesce((
            select jsonb_agg(jsonb_build_object('barcode', barcode, 'name', name, 'scans', n, 'fail', f) order by n desc) from (
                select barcode, max(scan->>'productName') name, count(*) n, count(*) filter (where status = 'FAIL') f
                from public.program_items where created_at >= since and barcode is not null
                group by barcode order by 3 desc limit 10) x), '[]'::jsonb),
        'totals', jsonb_build_object(
            'users', (select count(*) from public.app_users),
            'items', (select count(*) from public.program_items),
            'sharedPrograms', (select count(*) from public.programs p where (select count(*) from public.program_members m where m.program_id = p.id) > 1),
            'receipts', (select count(*) from public.receipts),
            'prices', (select count(*) from public.prices),
            'communityProducts', (select count(*) from public.products where source = 'community'),
            'pendingLabels', (select count(*) from public.product_submissions where status = 'pending'),
            'products', (select count(*) from public.products))
    ) into out;
    return out;
end $$;
grant execute on function public.analytics_overview(int) to authenticated;
