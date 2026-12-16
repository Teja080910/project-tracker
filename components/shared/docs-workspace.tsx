'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  BookOpen,
  Plus,
  FileText,
  ChevronRight,
  ChevronDown,
  Trash2,
  Pencil,
  Loader2,
  ArrowLeft,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { BackButton } from '@/components/shared/back-button';
import { EmptyState } from '@/components/shared/empty-state';
import { RichTextEditor } from '@/components/shared/rich-text-editor';
import { ConfirmDeleteDialog } from '@/components/shared/confirm-delete-dialog';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { formatRelativeTime, cn } from '@/lib/utils';
import { useUrlBoolean, useUrlParams, useUrlString } from '@/lib/use-url-state';
import { usePermissions } from '@/lib/use-permissions';
import { toast } from 'sonner';

type WorkspaceDoc = {
  id: string;
  parent_id: string | null;
  title: string;
  content: string;
  visibility: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  workstream_id?: string | null;
  team_id?: string;
  project_id?: string;
};

interface DocNode extends WorkspaceDoc {
  children: DocNode[];
}

function buildTree(docs: WorkspaceDoc[]): DocNode[] {
  const map = new Map<string, DocNode>();
  docs.forEach((d) => map.set(d.id, { ...d, children: [] }));
  const roots: DocNode[] = [];
  map.forEach((node) => {
    if (node.parent_id && map.has(node.parent_id)) {
      map.get(node.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  });
  return roots;
}

function flattenTree(nodes: DocNode[], depth = 0): { id: string; title: string; depth: number }[] {
  const out: { id: string; title: string; depth: number }[] = [];
  nodes.forEach((n) => {
    out.push({ id: n.id, title: n.title, depth });
    out.push(...flattenTree(n.children, depth + 1));
  });
  return out;
}

function DocTreeNode({
  node,
  selectedId,
  collapsed,
  onToggle,
  onSelect,
  onAddChild,
  onDelete,
  canCreate,
  canDelete,
}: {
  node: DocNode;
  selectedId: string | null;
  collapsed: Set<string>;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
  onAddChild: (id: string) => void;
  onDelete: (doc: WorkspaceDoc) => void;
  canCreate: boolean;
  canDelete: boolean;
}) {
  const isOpen = !collapsed.has(node.id);
  const hasChildren = node.children.length > 0;
  const isSelected = selectedId === node.id;

  return (
    <div>
      <div
        className={cn(
          'group flex items-center gap-0.5 rounded-lg pr-1 transition-colors',
          isSelected ? 'bg-primary/10 text-primary' : 'hover:bg-secondary/60'
        )}
      >
        <button
          type="button"
          onClick={() => onToggle(node.id)}
          className="flex h-7 w-6 shrink-0 items-center justify-center text-muted-foreground"
          aria-label={isOpen ? 'Collapse' : 'Expand'}
        >
          {hasChildren ? (
            isOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )
          ) : (
            <span className="h-3.5 w-3.5" />
          )}
        </button>
        <button
          type="button"
          onClick={() => onSelect(node.id)}
          className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left text-sm"
        >
          <FileText className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{node.title}</span>
        </button>
        {(canCreate || canDelete) && (
          <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
            {canCreate && (
              <button
                type="button"
                onClick={() => onAddChild(node.id)}
                title="Add sub-page"
                aria-label="Add sub-page"
                className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => onDelete(node)}
                title="Delete page"
                aria-label="Delete page"
                className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
      {isOpen && hasChildren && (
        <div className="ml-3 space-y-0.5 border-l border-border/60 pl-2">
          {node.children.map((child) => (
            <DocTreeNode
              key={child.id}
              node={child}
              selectedId={selectedId}
              collapsed={collapsed}
              onToggle={onToggle}
              onSelect={onSelect}
              onAddChild={onAddChild}
              onDelete={onDelete}
              canCreate={canCreate}
              canDelete={canDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export interface DocsWorkspaceProps {
  scope: 'team' | 'project' | 'workstream';
  ownerId: string;
  uploadProjectId: string;
  workstreamId?: string | null;
  workstreams?: Array<{ id: string; name: string; slug?: string }>;
  title?: string;
  subtitle?: string;
  backHref?: string;
}

export function DocsWorkspace(props: DocsWorkspaceProps) {
  return (
    <Suspense fallback={null}>
      <DocsWorkspaceContent {...props} />
    </Suspense>
  );
}

function DocsWorkspaceContent({
  scope,
  ownerId,
  uploadProjectId,
  workstreamId,
  workstreams = [],
  title = 'Docs',
  subtitle,
  backHref,
}: DocsWorkspaceProps) {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const selectedId = searchParams.get('doc');
  const table = scope === 'team' ? 'team_docs' : 'project_docs';
  const permissionPrefix = scope === 'team' ? 'team.docs' : 'project.docs';
  const permissionScope =
    scope === 'team'
      ? { scope: 'team' as const, id: ownerId }
      : scope === 'project'
        ? { scope: 'project' as const, id: ownerId }
        : { scope: 'workstream' as const, id: workstreamId ?? '' };
  const { can } = usePermissions(permissionScope);
  const canCreate = can(`${permissionPrefix}.create`);
  const canUpdate = can(`${permissionPrefix}.update`);
  const canDelete = can(`${permissionPrefix}.delete`);

  const [docs, setDocs] = useState<WorkspaceDoc[]>([]);
  const [workstreamFilter, setWorkstreamFilter] = useUrlString('workstream', 'all');
  const [showArchived, setShowArchived] = useUrlBoolean('archived');
  const { updateParams } = useUrlParams();
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editVisibility, setEditVisibility] = useState('team');
  const [saving, setSaving] = useState(false);
  const [newPageOpen, setNewPageOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newParentId, setNewParentId] = useState('none');
  const [newWorkstreamId, setNewWorkstreamId] = useState('none');
  const [newVisibility, setNewVisibility] = useState('team');
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceDoc | null>(null);
  const [deleting, setDeleting] = useState(false);

  const selectDoc = useCallback(
    (id: string | null) => {
      setEditing(false);
      updateParams({ doc: id ?? '' });
    },
    [updateParams]
  );

  const fetchData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    let query = platform.from(table).select('*');
    if (scope === 'team') query = query.eq('team_id', ownerId);
    else query = query.eq('project_id', ownerId);
    if (scope === 'workstream' && workstreamId) {
      query = query.eq('workstream_id', workstreamId);
    }
    const { data, error } = await query.order('created_at', { ascending: true });
    if (error) toast.error(error.message);
    setDocs((data as unknown as WorkspaceDoc[]) ?? []);
    setLoading(false);
  }, [user, table, scope, ownerId, workstreamId]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const visibleDocs = useMemo(
    () =>
      docs
        .filter((doc) => showArchived || !doc.archived_at)
        .filter((doc) => {
          if (scope !== 'project') return true;
          if (workstreamFilter === 'all') return true;
          if (workstreamFilter === 'none') return !doc.workstream_id;
          return doc.workstream_id === workstreamFilter;
        }),
    [docs, scope, showArchived, workstreamFilter]
  );
  const tree = useMemo(() => buildTree(visibleDocs), [visibleDocs]);
  const flatDocs = useMemo(() => flattenTree(tree), [tree]);
  const selectedDoc = useMemo(
    () => visibleDocs.find((d) => d.id === selectedId) ?? null,
    [visibleDocs, selectedId]
  );

  const toggleCollapsed = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openNewPage = (parentId: string | null) => {
    if (!canCreate) return;
    setNewTitle('');
    setNewParentId(parentId ?? 'none');
    setNewWorkstreamId('none');
    setNewVisibility('team');
    setNewPageOpen(true);
  };

  const createPage = async () => {
    if (!user || !canCreate) return;
    const nextTitle = newTitle.trim() || 'Untitled';
    setCreating(true);
    const payload: Record<string, unknown> = {
      parent_id: newParentId === 'none' ? null : newParentId,
      visibility: newVisibility,
      title: nextTitle,
      content: '',
      created_by: user.id,
      updated_by: user.id,
    };
    if (scope === 'team') {
      payload.team_id = ownerId;
    } else {
      payload.project_id = ownerId;
      payload.workstream_id =
        scope === 'workstream'
          ? workstreamId ?? null
          : newWorkstreamId === 'none'
            ? null
            : newWorkstreamId;
    }
    const { data, error } = await platform.from(table).insert(payload).select().single();
    setCreating(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setNewPageOpen(false);
    await fetchData();
    const created = data as unknown as WorkspaceDoc;
    selectDoc(created.id);
    setEditTitle(nextTitle);
    setEditContent('');
    setEditVisibility(newVisibility);
    setEditing(true);
    toast.success('Page created');
  };

  const startEdit = () => {
    if (!selectedDoc || !canUpdate) return;
    setEditTitle(selectedDoc.title);
    setEditContent(selectedDoc.content);
    setEditVisibility(selectedDoc.visibility ?? 'team');
    setEditing(true);
  };

  const saveDoc = async () => {
    if (!selectedDoc || !user || !canUpdate) return;
    const nextTitle = editTitle.trim() || 'Untitled';
    setSaving(true);
    const { error } = await platform
      .from(table)
      .update({
        title: nextTitle,
        content: editContent,
        visibility: editVisibility,
        updated_by: user.id,
      })
      .eq('id', selectedDoc.id);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setEditing(false);
    await fetchData();
    toast.success('Page saved');
  };

  const deleteDoc = async () => {
    if (!deleteTarget || !canDelete) return;
    setDeleting(true);
    const { error } = await platform.from(table).delete().eq('id', deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    if (selectedId === deleteTarget.id) selectDoc(null);
    await fetchData();
    toast.success('Page deleted');
  };

  const handleDocContentClick = async (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.type !== 'checkbox') return;
    if (!selectedDoc) return;
    if (!canUpdate) {
      event.preventDefault();
      return;
    }
    const item = target.closest('li[data-type="taskItem"]') as HTMLLIElement | null;
    if (!item) return;
    const checked = target.checked;
    item.setAttribute('data-checked', checked ? 'true' : 'false');
    if (checked) target.setAttribute('checked', 'checked');
    else target.removeAttribute('checked');
    const nextContent = event.currentTarget.innerHTML;
    setDocs((prev) =>
      prev.map((doc) =>
        doc.id === selectedDoc.id
          ? { ...doc, content: nextContent, updated_at: new Date().toISOString() }
          : doc
      )
    );
    if (user?.id) {
      const { error } = await platform
        .from(table)
        .update({ content: nextContent, updated_by: user.id })
        .eq('id', selectedDoc.id);
      if (error) {
        toast.error(error.message);
        await fetchData();
      }
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          <Skeleton className="h-64" />
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 animate-fade-in-up sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2">
          {backHref && <BackButton fallbackHref={backHref} />}
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
            {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
          </div>
        </div>
        {canCreate && (
          <Button className="w-full sm:w-auto" onClick={() => openNewPage(null)}>
            <Plus className="h-4 w-4 mr-2" />
            New Page
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {scope === 'project' && workstreams.length > 0 && (
          <Select value={workstreamFilter} onValueChange={setWorkstreamFilter}>
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All workstreams</SelectItem>
              <SelectItem value="none">Project pages</SelectItem>
              {workstreams.map((stream) => (
                <SelectItem key={stream.id} value={stream.id}>{stream.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <Switch checked={showArchived} onCheckedChange={setShowArchived} />
          Show archived
        </label>
      </div>

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        {/* Pages tree */}
        <div className={cn(selectedDoc ? 'hidden lg:block' : 'block')}>
          <Card>
            <CardContent className="p-2">
              {flatDocs.length === 0 ? (
                <div className="px-2 py-6 text-center text-sm text-muted-foreground">
                  No pages yet
                </div>
              ) : (
                <div className="space-y-0.5">
                  {tree.map((node) => (
                    <DocTreeNode
                      key={node.id}
                      node={node}
                      selectedId={selectedId}
                      collapsed={collapsed}
                      onToggle={toggleCollapsed}
                      onSelect={selectDoc}
                      onAddChild={(id) => openNewPage(id)}
                      onDelete={(doc) => setDeleteTarget(doc)}
                      canCreate={canCreate}
                      canDelete={canDelete}
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Page content */}
        <div className={cn(!selectedDoc ? 'hidden lg:block' : 'block')}>
          <Card className="min-h-[420px]">
            <CardContent className="p-5 sm:p-6">
              {!selectedDoc ? (
                <EmptyState
                  icon={BookOpen}
                  title={flatDocs.length === 0 ? 'No documentation yet' : 'No page selected'}
                  description={
                    flatDocs.length === 0
                      ? 'Create the first page to start documenting'
                      : 'Choose a page from the list or create a new one'
                  }
                  action={
                    flatDocs.length === 0 && canCreate ? (
                      <Button size="sm" onClick={() => openNewPage(null)}>
                        New Page
                      </Button>
                    ) : undefined
                  }
                />
              ) : editing ? (
                <div className="space-y-4">
                  <Input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="text-lg font-semibold"
                    placeholder="Page title"
                  />
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">Visibility</span>
                    <Select value={editVisibility} onValueChange={setEditVisibility}>
                      <SelectTrigger className="h-8 w-36 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="team">Team</SelectItem>
                        <SelectItem value="private">Private</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <RichTextEditor
                    key={selectedDoc.id}
                    content={editContent}
                    onChange={setEditContent}
                    projectId={uploadProjectId}
                    placeholder="Start writing..."
                  />
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" onClick={() => setEditing(false)} disabled={saving}>
                      Cancel
                    </Button>
                    <Button onClick={saveDoc} disabled={saving}>
                      {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                      Save
                    </Button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => selectDoc(null)}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground lg:hidden"
                        aria-label="All pages"
                      >
                        <ArrowLeft className="h-4 w-4" />
                      </button>
                      <h1 className="truncate text-xl font-semibold tracking-tight">
                        {selectedDoc.title}
                      </h1>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {canUpdate && (
                        <Button variant="ghost" size="sm" onClick={startEdit}>
                          <Pencil className="h-4 w-4 mr-1.5" />
                          Edit
                        </Button>
                      )}
                      {canDelete && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => setDeleteTarget(selectedDoc)}
                          aria-label="Delete page"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <p className="text-xs text-muted-foreground">
                      Updated {formatRelativeTime(selectedDoc.updated_at)}
                    </p>
                    <Badge variant="outline" className="text-[10px]">{selectedDoc.visibility ?? 'team'}</Badge>
                    {selectedDoc.archived_at && <Badge variant="secondary" className="text-[10px]">Archived</Badge>}
                  </div>
                  <div className="mt-5">
                    {selectedDoc.content ? (
                      <div
                        className="doc-content"
                        onClick={handleDocContentClick}
                        dangerouslySetInnerHTML={{ __html: selectedDoc.content }}
                      />
                    ) : (
                      <p className="text-sm italic text-muted-foreground">
                        This page is empty. Click Edit to start writing.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* New page dialog */}
      <Dialog open={newPageOpen} onOpenChange={setNewPageOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>New Page</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">Title</label>
              <Input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Getting started"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !creating) createPage();
                }}
              />
            </div>
            {scope === 'project' && workstreams.length > 0 && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Workstream</label>
                <Select value={newWorkstreamId} onValueChange={setNewWorkstreamId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Project page</SelectItem>
                    {workstreams.map((stream) => (
                      <SelectItem key={stream.id} value={stream.id}>{stream.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {scope === 'workstream' && subtitle && (
              <p className="rounded-md border border-border/60 bg-secondary/30 px-3 py-2 text-xs text-muted-foreground">
                This page belongs to the workstream: {subtitle}
              </p>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium">Visibility</label>
              <Select value={newVisibility} onValueChange={setNewVisibility}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="team">Team</SelectItem>
                  <SelectItem value="private">Private</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Parent page</label>
              <Select value={newParentId} onValueChange={setNewParentId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None (top level)</SelectItem>
                  {flatDocs.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {`${'— '.repeat(d.depth)}${d.title}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button onClick={createPage} disabled={creating}>
              {creating && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Create Page
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete Page"
        description={`Delete "${deleteTarget?.title}"? Sub-pages will be kept and moved to the top level.`}
        confirmText={deleteTarget?.title ?? ''}
        onConfirm={deleteDoc}
        loading={deleting}
      />
    </div>
  );
}
