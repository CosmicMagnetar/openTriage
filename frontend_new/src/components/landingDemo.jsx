/**
 * The walkthrough on the landing page. Every step shows something the app does
 * today, with made-up sample names. Don't add a feature here before it ships,
 * and don't add numbers that read like results we have measured.
 */
import { BookOpen, Check, FolderPlus, GitPullRequest, Github, MessageSquare, Search, Shield, Tag, Trophy, Users } from 'lucide-react';

const Row = ({ icon: Icon, title, note, tag, tone = 'text-[#5fbf62]' }) => (
    <li className="flex items-center gap-3 p-3 bg-[#17171b]/60 rounded-lg border border-white/10">
        <Icon className={`w-5 h-5 shrink-0 ${tone}`} aria-hidden="true" />
        <div className="flex-1 min-w-0">
            <div className="text-[#ececef] text-sm font-medium">{title}</div>
            {note && <div className="text-[#8c8c95] text-xs mt-0.5">{note}</div>}
        </div>
        {tag && <span className={`shrink-0 text-xs font-medium ${tone}`}>{tag}</span>}
    </li>
);

const Panel = ({ title, text, rows }) => (
    <div>
        <h4 className="text-[#ececef] font-semibold">{title}</h4>
        <p className="text-[#8c8c95] text-sm mt-1 mb-4">{text}</p>
        <ul className="space-y-2">{rows.map((r) => <Row key={r.title} {...r} />)}</ul>
    </div>
);

const BLUE = 'text-[#5b9dff]';
const AMBER = 'text-[#e3a72f]';

const connect = {
    icon: Github, title: 'Connect GitHub', color: 'emerald',
    content: <Panel title="Sign in with GitHub" text="OpenTriage reads your issues, pull requests and repositories with your own GitHub access."
        rows={[
            { icon: Shield, title: 'You stay in control', note: 'It comments, labels or merges only when you press the button.' },
            { icon: Check, title: 'Leave any time', note: 'Delete your account and its data from Settings.' },
        ]} />,
};

export const DEMO_STEPS = {
    contributor: [
        connect,
        {
            icon: Search, title: 'Find an issue', color: 'blue',
            content: <Panel title="Issues that fit you" text="Ranked from your languages and past work, with the reason next to each one."
                rows={[
                    { icon: Search, title: 'Keep the cursor position after paste', note: 'sample/editor · Uses TypeScript, like your last pull requests', tag: 'good first issue' },
                    { icon: Search, title: 'Explain retries in the setup guide', note: 'sample/queue · Docs, a small change', tag: 'documentation', tone: BLUE },
                ]} />,
        },
        {
            icon: Check, title: 'Check it is free', color: 'purple',
            content: <Panel title="Before you start" text="See if someone is already on it, so two people don't do the same work."
                rows={[
                    { icon: Users, title: 'Nobody has claimed it', note: 'No assignee and no recent "I\'ll take this"', tag: 'Free' },
                    { icon: GitPullRequest, title: 'No open pull request mentions it', tag: 'Free' },
                    { icon: MessageSquare, title: 'Maintainers replied here recently', tag: 'Active', tone: BLUE },
                ]} />,
        },
        {
            icon: BookOpen, title: 'Read the repo', color: 'orange',
            content: <Panel title="Repo lens" text="What a newcomer needs to know, read from the repository's own files."
                rows={[
                    { icon: BookOpen, title: 'How to set it up and run the tests' },
                    { icon: Users, title: 'Who reviews this part of the code', tone: BLUE },
                    { icon: Tag, title: 'Where first-time contributors usually start', tone: AMBER },
                ]} />,
        },
        {
            icon: GitPullRequest, title: 'Track your PRs', color: 'cyan',
            content: <Panel title="Your pull requests" text="Sorted by who has to act next."
                rows={[
                    { icon: GitPullRequest, title: 'Fix date parsing in exports', note: 'A reviewer asked for a change', tag: 'Your turn', tone: AMBER },
                    { icon: GitPullRequest, title: 'Add keyboard shortcuts', note: 'Checks passed', tag: 'Waiting for review', tone: BLUE },
                ]} />,
        },
        {
            icon: Trophy, title: 'Earn badges', color: 'amber',
            content: <Panel title="Badges from real work" text="Counted from your merged pull requests and reviews on GitHub."
                rows={[
                    { icon: Trophy, title: 'Merged pull requests', note: 'Moves up as your work is accepted', tone: AMBER },
                    { icon: Users, title: 'Reviews for other people', note: 'Helping counts too' },
                ]} />,
        },
    ],
    maintainer: [
        connect,
        {
            icon: FolderPlus, title: 'Choose repos', color: 'blue',
            content: <Panel title="Pick the repositories you maintain" text="Only the ones you choose are tracked. Nothing changes on GitHub."
                rows={[
                    { icon: FolderPlus, title: 'sample/editor', note: 'You are an admin', tag: 'Tracked' },
                    { icon: FolderPlus, title: 'sample/queue', note: 'You can push', tag: 'Track', tone: BLUE },
                ]} />,
        },
        {
            icon: Tag, title: 'Triage', color: 'purple',
            content: <Panel title="Sort new issues" text="Clear rules suggest a type and what is missing. You decide."
                rows={[
                    { icon: Tag, title: 'Crash when the config file is empty', note: 'Has steps to reproduce', tag: 'Bug', tone: AMBER },
                    { icon: Tag, title: 'It does not work', note: 'No version and no steps', tag: 'Needs info', tone: BLUE },
                ]} />,
        },
        {
            icon: GitPullRequest, title: 'Review queue', color: 'orange',
            content: <Panel title="Who is waiting on you" text="Reviews, replies and merges, longest wait first."
                rows={[
                    { icon: GitPullRequest, title: 'Add retry to uploads', note: 'First pull request from this person', tag: 'Review', tone: AMBER },
                    { icon: GitPullRequest, title: 'Update the setup guide', note: 'Approved and checks passed', tag: 'Ready to merge' },
                ]} />,
        },
        {
            icon: MessageSquare, title: 'Saved replies', color: 'cyan',
            content: <Panel title="Answer faster" text="Start from a saved reply, edit it, then post it yourself."
                rows={[
                    { icon: MessageSquare, title: 'Ask for steps to reproduce' },
                    { icon: MessageSquare, title: 'Welcome a first-time contributor', tone: BLUE },
                ]} />,
        },
        {
            icon: Users, title: 'Community', color: 'amber',
            content: <Panel title="Look after contributors" text="Notice people before they drift away."
                rows={[
                    { icon: Users, title: 'Rising contributors', note: 'People whose work keeps getting merged' },
                    { icon: Users, title: 'Stalled claims', note: 'Issues someone took and went quiet on', tone: AMBER },
                ]} />,
        },
    ],
};
