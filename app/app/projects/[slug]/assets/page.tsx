'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Archive,
  Copy,
  Download,
  File as FileIcon,
  Image as ImageIcon,
  Link2,
  Loader2,
  Package,
  Plus,
  Upload,
  Video,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { BackButton } from '@/components/shared/back-button';
import { EmptyState } from '@/components/shared/empty-state';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { isGlobalAdmin, loadTeamAccess } from '@/lib/access';
import { getAssetKindLabel, getWorkstreamKindLabel } from '@/lib/constants';
import { cn, formatDate } from '@/lib/utils';
import { useUrlString } from '@/lib/use-url-state';
import { toast } from 'sonner';
import type { Project, ProjectAsset, Workstream } from '@/lib/types';

const ASSET_KINDS = ['apk', 'web_release', 'document', 'image', 'video', 'link', 'other'];

function AssetIcon({ kind }: { kind: string }) {
  if (kind === 'image') return <ImageIcon className="h-5 w-5" />;
  if (kind === 'video') return <Video className="h-5 w-5" />;
  if (kind === 'link') return <Link2 className="h-5 w-5" />;
  return <FileIcon className="h-5 w-5" />;
}

export default function AssetsPage() {
  const params = useParams();
  const { user, profile } = useAuth();
  const projectSlug = params.slug as string;

  const [project, setProject] = useState<Project | null>(null);
  const [workstreams, setWorkstreams] = useState<Workstream[]>([]);
  const [assets, setAssets] = useState<ProjectAsset[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [kindFilter, setKindFilter] = useUrlString('kind', 'all');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState('document');
  const [workstreamId, setWorkstreamId] = useState('none');
  const [source, setSource] = useState<'url' | 'file'>('url');
  const [externalUrl, setExternalUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchData = useCallback(async () => {
    if (!user || !profile) return;
    setLoading(true);
    const { data: projectData } = await platform
      .from('projects')
      .select('*')
      .eq('slug', projectSlug)
      .maybeSingle();
    const projectRow = (projectData as Project | null) ?? null;
    setProject(projectRow);
    if (!projectRow) {
      setLoading(false);
      return;
    }

    const [membershipRes, teamAccess] = await Promise.all([
      platform
        .from('project_members')
        .select('role')
        .eq('project_id', projectRow.id)
        .eq('user_id', user.id)
        .maybeSingle(),
      loadTeamAccess(user.id),
    ]);
    const teamRole = projectRow.team_id ? teamAccess.roles.get(projectRow.team_id) : undefined;
    const isAdmin =
      isGlobalAdmin(profile) ||
      projectRow.owner_id === user.id ||
      (membershipRes.data as { role?: string } | null)?.role === 'project_admin' ||
      teamRole === 'team_admin' ||
      teamRole === 'owner';
    setCanManage(!!isAdmin);

    const [assetsRes, streamsRes] = await Promise.all([
      platform
        .from('project_assets')
        .select('*, uploader:profiles(*)')
        .eq('project_id', projectRow.id)
        .order('created_at', { ascending: false }),
      platform
        .from('workstreams')
        .select('*')
        .eq('project_id', projectRow.id)
        .is('archived_at', null)
        .order('position', { ascending: true }),
    ]);
    setAssets(((assetsRes.data as ProjectAsset[]) ?? []).filter((asset) => !asset.archived_at));
    setWorkstreams((streamsRes.data as Workstream[]) ?? []);
    setLoading(false);
  }, [user, profile, projectSlug]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const openCreate = () => {
    setTitle('');
    setKind('document');
    setWorkstreamId('none');
    setSource('url');
    setExternalUrl('');
    setFile(null);
    setDialogOpen(true);
  };

  const createAsset = async () => {
    if (!project || !user) return;
    if (!title.trim()) {
      toast.error('Title is required');
      return;
    }
    if (source === 'url' && !externalUrl.trim()) {
      toast.error('Enter an external URL or switch to file upload');
      return;
    }
    if (source === 'file' && !file) {
      toast.error('Choose a file to upload');
      return;
    }
    setSaving(true);
    let storagePath: string | null = null;
    if (source === 'file' && file) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${project.id}/${kind}/${Date.now()}-${safeName}`;
      const { error: uploadError } = await platform
        .storage
        .from('assets')
        .upload(path, file, { contentType: file.type || 'application/octet-stream' });
      if (uploadError) {
        toast.error(uploadError.message);
        setSaving(false);
        return;
      }
      storagePath = path;
    }
    const { data, error } = await platform
      .from('project_assets')
      .insert({
        project_id: project.id,
        workstream_id: workstreamId === 'none' ? null : workstreamId,
        kind,
        title: title.trim(),
        file_name: file?.name ?? null,
        size_bytes: file?.size ?? null,
        storage_path: storagePath,
        external_url: source === 'url' ? externalUrl.trim() : null,
        version_label: null,
        uploaded_by: user.id,
        archived_at: null,
      })
      .select()
      .single();
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    if (!data) {
      toast.error('Could not add asset');
      return;
    }
    setDialogOpen(false);
    await fetchData();
    toast.success('Asset added');
  };

  const archiveAsset = async (asset: ProjectAsset) => {
    if (!user) return;
    const { error } = await platform
      .from('project_assets')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', asset.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await fetchData();
    toast.success('Asset archived');
  };

  const filtered = assets.filter((asset) => kindFilter === 'all' || asset.kind === kindFilter);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-10" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-40" />)}</div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Project not found.
        <div className="mt-4"><Button variant="outline" asChild><Link href="/app/teams">Back to Teams</Link></Button></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 animate-fade-in-up sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <BackButton fallbackHref={`/app/projects/${projectSlug}`} />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Assets</h1>
            <p className="text-sm text-muted-foreground">{project.name}</p>
          </div>
        </div>
        {canManage && <Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Add Asset</Button>}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Select value={kindFilter} onValueChange={setKindFilter}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All kinds</SelectItem>
            {ASSET_KINDS.map((assetKind) => (
              <SelectItem key={assetKind} value={assetKind}>{getAssetKindLabel(assetKind)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">{filtered.length} asset{filtered.length === 1 ? '' : 's'}</span>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-6">
            <EmptyState
              icon={Package}
              title={kindFilter === 'all' ? 'No assets yet' : `No ${getAssetKindLabel(kindFilter)} assets`}
              description="Upload files or add links to share deliverables for this project."
              action={canManage ? <Button size="sm" onClick={openCreate}>Add Asset</Button> : undefined}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((asset) => {
            const url = asset.storage_path
              ? platform.storage.from('assets').getPublicUrl(asset.storage_path).data.publicUrl
              : asset.external_url;
            const stream = workstreams.find((candidate) => candidate.id === asset.workstream_id);
            return (
              <Card key={asset.id} className="card-hover">
                <CardContent className="flex h-full flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <AssetIcon kind={asset.kind} />
                    </div>
                    <Badge variant="outline" className="text-[10px]">{getAssetKindLabel(asset.kind)}</Badge>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium" title={asset.title}>{asset.title}</p>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {formatDate(asset.created_at)}
                      {stream ? ` · ${workstreams.length ? stream.name : getWorkstreamKindLabel(stream.kind_key)}` : ''}
                    </p>
                  </div>
                  <div className="mt-auto flex flex-wrap items-center gap-1 border-t border-border/60 pt-3">
                    {url && (
                      <>
                        <a href={url} target="_blank" rel="noreferrer" download={asset.file_name ?? undefined}>
                          <Button variant="ghost" size="sm" className="h-7 text-[11px]"><Download className="h-3.5 w-3.5 mr-1" />Download</Button>
                        </a>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() => {
                            void navigator.clipboard.writeText(url);
                            toast.success('Link copied');
                          }}
                        >
                          <Copy className="h-3.5 w-3.5 mr-1" />Copy link
                        </Button>
                      </>
                    )}
                    {canManage && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className={cn('ml-auto h-7 w-7 text-muted-foreground hover:text-destructive')}
                        onClick={() => archiveAsset(asset)}
                        title="Archive asset"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Asset</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-2 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="asset-title">Title *</Label>
              <Input id="asset-title" value={title} onChange={(event) => setTitle(event.target.value)} autoFocus />
            </div>
            <div className="space-y-2">
              <Label>Kind</Label>
              <Select value={kind} onValueChange={setKind}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ASSET_KINDS.map((assetKind) => (
                    <SelectItem key={assetKind} value={assetKind}>{getAssetKindLabel(assetKind)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Workstream</Label>
              <Select value={workstreamId} onValueChange={setWorkstreamId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Project-wide</SelectItem>
                  {workstreams.map((stream) => (
                    <SelectItem key={stream.id} value={stream.id}>
                      {stream.name} · {getWorkstreamKindLabel(stream.kind_key)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Source</Label>
              <Select value={source} onValueChange={(value) => setSource(value as 'url' | 'file')}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="url">External URL</SelectItem>
                  <SelectItem value="file">File upload</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {source === 'url' ? (
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="asset-url">URL *</Label>
                <Input id="asset-url" type="url" placeholder="https://..." value={externalUrl} onChange={(event) => setExternalUrl(event.target.value)} />
              </div>
            ) : (
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="asset-file">File *</Label>
                <div className="flex items-center gap-2">
                  <Upload className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <Input
                    id="asset-file"
                    type="file"
                    onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                    className="h-9 py-1"
                  />
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
            <Button onClick={createAsset} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Add Asset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
