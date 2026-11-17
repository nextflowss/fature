/// <reference path="./functions.d.ts" />
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

export default function useKitchenActions(organization) {
  const client = useQueryClient();
  const lock = useRef(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const act = async (ticket) => {
    if (lock.current) return false;
    lock.current = true; setBusy(ticket.key); setError('');
    try {
      const response = await base44.functions.invoke('manageKitchen', { action: ticket.status === 'pending' ? 'dispatch' : 'advance', source: ticket.source, id: ticket.recordId, organization_id: organization, batch_id: ticket.batchId, expected_status: ticket.status });
      if (!response.data?.ok) throw new Error(response.data?.error || 'Não foi possível salvar.');
      await Promise.all([client.invalidateQueries({ queryKey: ['kitchen', organization] }), client.invalidateQueries({ queryKey: ['native-orders', organization] }), client.invalidateQueries({ queryKey: ['pos-tables', organization] })]);
      return true;
    } catch (failure) {
      setError(failure.response?.data?.error || failure.message || 'Não foi possível salvar. Tente novamente.');
      await client.invalidateQueries({ queryKey: ['kitchen', organization] });
      return false;
    } finally { lock.current = false; setBusy(''); }
  };
  return { act, busy, error };
}