'use client';

import type { Fabric } from '@/services/fabric.service';
import { useApp } from './provider';
import { MasterList } from './master-list';

/** The Fabric tab: every fabric, with add, edit, Active / Inactive and delete (a fabric on a challan can only be made inactive). */
export function FabricList({ refreshKey, onAdd, onEdit }: { refreshKey: number; onAdd: () => void; onEdit: (f: Fabric) => void }) {
  const { perms } = useApp();
  return (
    <MasterList<Fabric>
      api="fabrics" listKey="fabrics" refreshKey={refreshKey}
      columns={[{ header: 'fabricName', width: 68, cell: (f) => f.name }]}
      searchText={(f) => f.name} title={(f) => f.name}
      card={(f) => <p className="text-lg font-semibold leading-tight [overflow-wrap:anywhere]">{f.name}</p>}
      perms={{ add: perms.can_add_design, edit: perms.can_edit_design, delete: perms.can_delete_design }}
      labels={{ search: 'searchFabrics', empty: 'noFabrics', noActive: 'noActiveFabrics', inactive: 'inactiveFabrics', add: 'fabric' }}
      cards
      onAdd={onAdd} onEdit={onEdit}
    />
  );
}
