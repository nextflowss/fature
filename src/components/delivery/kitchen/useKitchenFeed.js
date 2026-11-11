import { useEffect } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

export default function useKitchenFeed(organization, source, stage, channel) {
  const client = useQueryClient();
  const entity = source === 'native' ? base44.entities.NativeOrder : base44.entities.PosSale;
  const enabled = Boolean(organization) && (source === 'native' ? stage !== 'pending' && ['all', 'delivery', 'pickup'].includes(channel) : ['all', 'counter', 'table'].includes(channel));
  const query = useInfiniteQuery({
    queryKey: ['kitchen', organization, source, stage, channel], enabled, initialPageParam: undefined,
    queryFn: ({ pageParam }) => {
      const filter = { organization_id: organization };
      if (source === 'native') filter.status = stage;
      else { filter.status = { $ne: 'cancelled' }; if (stage === 'pending') filter.kitchen_dispatch_pending = true; else filter['kitchen_batches.status'] = stage; }
      if (channel !== 'all') filter[source === 'native' ? 'fulfillment_type' : 'sale_type'] = channel;
      return entity.filter(filter, { sort: 'created_date', limit: 30, cursor: pageParam });
    },
    getNextPageParam: (last) => last.has_more ? last.next_cursor : undefined,
    staleTime: 15000, refetchOnWindowFocus: true, retry: false,
  });
  useEffect(() => {
    if (!enabled) return;
    let timer;
    const unsubscribe = entity.subscribe((event) => {
      if (event.data?.organization_id && event.data.organization_id !== organization) return;
      clearTimeout(timer);
      timer = setTimeout(() => client.invalidateQueries({ queryKey: ['kitchen', organization, source] }), 250);
    });
    return () => { clearTimeout(timer); unsubscribe(); };
  }, [organization, source, enabled, entity, client]);
  return { ...query, enabled };
}