import { kitchenStages, kitchenChannels } from '@/components/delivery/kitchen/kitchenModel';

export default function KitchenFilters({ stage, channel, onStage, onChannel }) {
  return <div className="grid grid-cols-2 gap-2">
    <label className="min-w-0 text-xs text-muted-foreground">Etapa<select value={stage} onChange={(e) => onStage(e.target.value)} className="mt-1 w-full min-w-0 rounded-lg border border-input bg-background px-2 py-2 text-xs text-foreground">{kitchenStages.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
    <label className="min-w-0 text-xs text-muted-foreground">Modalidade<select value={channel} onChange={(e) => onChannel(e.target.value)} className="mt-1 w-full min-w-0 rounded-lg border border-input bg-background px-2 py-2 text-xs text-foreground">{Object.entries(kitchenChannels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
  </div>;
}