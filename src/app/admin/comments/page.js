'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatShortDate } from '@/lib/formatDate';

const PAGE_SIZE = 50;

export default function AdminCommentsPage() {
    const router = useRouter();
    const [rows, setRows] = useState([]);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const inFlight = useRef(false);
    const deletedIds = useRef(new Set());
    const [loadError, setLoadError] = useState(false);
    const [confirmingId, setConfirmingId] = useState(null);
    const [deletingId, setDeletingId] = useState(null);
    const [deleteError, setDeleteError] = useState('');

    const loadPage = useCallback(async (offset) => {
        if (inFlight.current) return;
        inFlight.current = true;
        setLoadingMore(true);
        setLoadError(false);
        // A first-page load (including a retry) shows the loading state, not the empty one.
        if (offset === 0) setLoading(true);
        let redirecting = false;
        try {
            const res = await fetch(`/api/admin/comments?limit=${PAGE_SIZE}&offset=${offset}`);
            if (res.status === 401) { redirecting = true; router.push('/admin/login'); return; }
            if (!res.ok) throw new Error('Failed to load comments');
            const { data: page, hasMore: more } = await res.json();
            // Drop rows deleted here while this request was in flight.
            const data = page.filter((r) => !deletedIds.current.has(r.id));
            setRows((prev) => {
                if (offset === 0) return data;
                const seen = new Set(prev.map((r) => r.id));
                return [...prev, ...data.filter((r) => !seen.has(r.id))];
            });
            setHasMore(more);
        } catch {
            setLoadError(true);
        } finally {
            inFlight.current = false;
            setLoadingMore(false);
            // Stay on the loading state while redirecting to login.
            if (!redirecting) setLoading(false);
        }
    }, [router]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount
        loadPage(0);
    }, [loadPage]);

    async function handleDelete(id) {
        setDeleteError('');
        setDeletingId(id);
        try {
            const res = await fetch(`/api/admin/comments/${id}`, { method: 'DELETE' });
            if (res.status === 401) { router.push('/admin/login'); return; }
            // 404 means it is already gone, which is what the admin wanted.
            if (!res.ok && res.status !== 404) {
                const data = await res.json().catch(() => ({}));
                setDeleteError(data.error || 'Could not delete the comment.');
                return;
            }
            deletedIds.current.add(id);
            setRows((prev) => prev.filter((r) => r.id !== id));
            setConfirmingId(null);
        } catch {
            setDeleteError('Network error. Please try again.');
        } finally {
            setDeletingId(null);
        }
    }

    const buttonClass = 'px-4 py-1.5 rounded-full border border-accent/30 dark:border-accentDark/30 text-sm font-medium hover:bg-accent/10 dark:hover:bg-accentDark/10 transition-colors cursor-pointer disabled:opacity-50';

    return (
        <div className="min-h-screen px-6 py-12 transition-colors duration-300">
            <div className="max-w-[900px] mx-auto">
                <header className="flex flex-col sm:flex-row justify-between items-center mb-12 gap-6">
                    <h1 className="text-3xl md:text-5xl font-bold tracking-tight">Comments</h1>
                    <Link href="/admin/jokes" className={buttonClass}>Jokes</Link>
                </header>

                {deleteError && (
                    <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">{deleteError}</p>
                )}
                {loadError && (
                    <p role="alert" className="mb-4 text-sm text-red-600 dark:text-red-400">Comments could not be loaded.</p>
                )}
                {loadError && rows.length === 0 && (
                    <button type="button" onClick={() => loadPage(0)} className={`${buttonClass} mb-4`}>
                        Try again
                    </button>
                )}

                {loading ? (
                    <p className="opacity-60">Loading comments...</p>
                ) : rows.length === 0 && !loadError ? (
                    <div className="glass rounded-[2rem] p-12 text-center shadow-modern">
                        <p className="opacity-50 text-lg">No comments yet.</p>
                    </div>
                ) : (
                    <ul className="space-y-4">
                        {rows.map((row) => (
                            <li key={row.id} className="glass rounded-2xl p-5 shadow-modern">
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2 text-sm">
                                    <span className="font-semibold">{row.name}</span>
                                    <span className="opacity-60">{formatShortDate(row.created_at)}</span>
                                    <span className="opacity-60">on</span>
                                    <Link href={`/blogs/${row.blog_slug}`} className="underline">{row.blog_title}</Link>
                                </div>
                                <p className="leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] mb-4">{row.body}</p>
                                {confirmingId === row.id ? (
                                    <div className="flex flex-wrap items-center gap-3">
                                        <span className="text-sm">Delete this comment?</span>
                                        <button
                                            type="button"
                                            onClick={() => handleDelete(row.id)}
                                            disabled={deletingId === row.id}
                                            className={`${buttonClass} text-red-600 dark:text-red-400`}
                                        >
                                            Confirm delete
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setConfirmingId(null)}
                                            disabled={deletingId === row.id}
                                            className={buttonClass}
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => { setDeleteError(''); setConfirmingId(row.id); }}
                                        className={buttonClass}
                                    >
                                        Delete
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}

                {hasMore && (
                    <div className="mt-8 text-center">
                        <button type="button" onClick={() => loadPage(rows.length)} disabled={loadingMore} className={buttonClass}>
                            Load more
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
