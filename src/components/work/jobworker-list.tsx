'use client';

import { sectionDef } from '@/lib/sections';
import type { Jobworker } from '@/services/jobworker.service';
import { useApp } from './provider';
import { MasterList } from './master-list';

/** The Jobwork tab: the people / firms steps are given to, with their types, Active / Inactive and delete. */
export function JobworkerList({ refreshKey, onAdd, onEdit }: { refreshKey: number; onAdd: () => void; onEdit: (j: Jobworker) => void }) {
  const { perms, sectionName } = useApp();
  const typesOf = (j: Jobworker) => j.types.map((g) => sectionName(g, sectionDef(g).labelKey)).join(', ');
  return (
    <MasterList<Jobworker>
      api="jobworkers" listKey="jobworkers" refreshKey={refreshKey}
      columns={[
        { header: 'name', width: 17, cell: (j) => j.name },
        { header: 'firmName', width: 20, cell: (j) => j.firm_name },
        { header: 'mobile', width: 13, cell: (j) => j.mobile },
        { header: 'jobType', width: 18, cell: typesOf },
      ]}
      searchText={(j) => `${j.name} ${j.firm_name} ${j.mobile}`} title={(j) => `${j.firm_name} (${j.name})`}
      card={(j) => (
        <>
          <p className="text-sm font-medium leading-tight [overflow-wrap:anywhere]">{j.firm_name} ({j.name})</p>
          <p className="text-xs text-muted-foreground">{j.mobile}</p>
          <p className="text-xs text-muted-foreground">{typesOf(j)}</p>
        </>
      )}
      perms={{ add: perms.can_add_design, edit: perms.can_edit_design, delete: perms.can_delete_design }}
      labels={{ search: 'searchJobworkers', empty: 'noJobworkers', noActive: 'noActiveJobworkers', inactive: 'inactiveJobworkers', add: 'jobwork' }}
      onAdd={onAdd} onEdit={onEdit}
    />
  );
}
