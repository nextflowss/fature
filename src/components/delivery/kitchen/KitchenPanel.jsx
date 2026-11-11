import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChefHat, RefreshCw } from 'lucide-react';
import KitchenFilters from '@/components/delivery/kitchen/KitchenFilters';
import KitchenFeed from '@/components/delivery/kitchen/KitchenFeed';
import useKitchenActions from '@/components/delivery/kitchen/useKitchenActions';

export default function KitchenPanel({ selectedOrganization, currentUser }) {
  const [stage, setStage] = useState('received');
  const [channel, setChannel] = useState('all');
  const [now, setNow] = useState(Date.now());
  const client = useQueryClient();
  const actions = useKitchenActions(selectedOrganization);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  if (!selectedOrganization) return <p>Selecione uma empresa para visualizar a cozinha.</p>;
  const canOperate = currentUser?.role === 'admin';
  return <div className="dark space-y-5 text-foreground">
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3"><div><h2 className="flex items-center gap-2 font-semibold"><ChefHat className="h-5 w-5" />Pedidos e cozinha</h2><p className="mt-2 text-sm text-muted-foreground">Na fila → Em preparo → Pronto → Entregue ou servido.</p></div><button aria-label="Atualizar cozinha" onClick={() => client.invalidateQueries({ queryKey: ['kitchen', selectedOrganization] })} className="rounded-lg border border-border p-2"><RefreshCw className="h-4 w-4" /></button></div>
      <KitchenFilters stage={stage} channel={channel} onStage={(value) => { setStage(value); if (value === 'pending' && ['delivery', 'pickup'].includes(channel)) setChannel('all'); }} onChannel={(value) => { setChannel(value); if (stage === 'pending' && ['delivery', 'pickup'].includes(value)) setStage('received'); }} />
      <p className="text-xs leading-relaxed text-muted-foreground">Cardápio online entra direto na fila. No PDV, salve a mesa ou finalize a venda e envie os itens à cozinha; pendências ficam em “PDV: a enviar”. Preparar não recebe pagamentos nem fecha mesas. Pedidos InstaDelivery continuam em “Pedidos”.</p>
      {!canOperate && <p className="text-xs text-muted-foreground">Modo consulta. Os novos controles de cozinha são exclusivos de administradores.</p>}
    </section>
    {actions.error && <p role="alert" className="rounded-lg border border-destructive p-3 text-sm text-destructive">{actions.error}</p>}
    {['native', 'pos'].map((source) => <KitchenFeed key={source} organization={selectedOrganization} source={source} stage={stage} channel={channel} now={now} canOperate={canOperate} busy={actions.busy} onAction={actions.act} />)}
  </div>;
}