import { Compass, Github, Zap, Users, BarChart3, GitPullRequest, Bot, BookOpen, ArrowRight, ChevronRight, Star, Mail, Play, CheckCircle2, Shield, Clock, Sparkles, Code2, Target, MessageSquare, Heart, ExternalLink, FolderPlus, GitBranch, Reply, UserPlus, Eye, Settings, Bell, ChevronDown, Cpu, Brain, Database, Workflow, Check, Tag, User, Award, Search, Send, MessageCircle, FileText, Layers, Trophy, Link } from 'lucide-react';
import Logo from './Logo';
import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import useAuthStore from '../stores/authStore';
import { GITHUB_LOGIN_URL } from '../lib/config';

// ============================================
// REUSABLE COMPONENTS
// ============================================

const SectionBadge = ({ children, color = 'green' }) => {
    const colors = {
        green: 'bg-[hsl(142,70%,45%,0.1)] text-[hsl(142,70%,55%)] border-[hsl(142,70%,45%,0.25)]',
        blue: 'bg-[hsl(217,91%,60%,0.1)] text-[hsl(217,91%,65%)] border-[hsl(217,91%,60%,0.25)]',
        purple: 'bg-[#a77ef0]/10 text-[#a77ef0] border-[#a77ef0]/25',
        yellow: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/25',
    };
    return (
        <span className={`inline-block px-3 py-1 mb-4 text-xs font-medium rounded-full border ${colors[color]}`}>
            {children}
        </span>
    );
};

const SectionTitle = ({ badge, badgeColor, title, subtitle }) => (
    <div className="text-center mb-16">
        {badge && <SectionBadge color={badgeColor}>{badge}</SectionBadge>}
        <h2 className="text-3xl md:text-4xl font-bold text-[hsl(210,11%,95%)] mb-4">{title}</h2>
        {subtitle && <p className="text-[hsl(210,11%,55%)] max-w-xl mx-auto">{subtitle}</p>}
    </div>
);

const FeatureCard = ({ icon: Icon, title, description }) => (
    <div className="group p-6 bg-[#050506] border border-white/10 rounded-xl hover:border-[#57ab5a]/50 transition-all hover:shadow-lg hover:shadow-[#57ab5a]/5">
        <div className="w-12 h-12 mb-4 bg-[#57ab5a]/10 rounded-lg flex items-center justify-center group-hover:bg-[#57ab5a]/15 transition-colors">
            <Icon className="w-6 h-6 text-[#5fbf62]" />
        </div>
        <h3 className="text-lg font-semibold text-[#ececef] mb-2">{title}</h3>
        <p className="text-sm text-[#6b6b74]">{description}</p>
    </div>
);

const AITechCard = ({ icon: Icon, name, description, color }) => {
    const colors = {
        green: 'from-[#57ab5a]/20 to-transparent border-[#57ab5a]/30',
        blue: 'from-[#5b9dff]/20 to-transparent border-[#5b9dff]/30',
        purple: 'from-[#a77ef0]/20 to-transparent border-[#a77ef0]/30',
        orange: 'from-orange-500/20 to-transparent border-orange-500/30',
    };
    const iconColors = {
        green: 'text-[#5fbf62]',
        blue: 'text-[#5b9dff]',
        purple: 'text-[#a77ef0]',
        orange: 'text-orange-400',
    };
    return (
        <div className={`p-6 rounded-xl bg-gradient-to-br ${colors[color]} border backdrop-blur-sm`}>
            <Icon className={`w-10 h-10 mb-4 ${iconColors[color]}`} />
            <h3 className="text-lg font-semibold text-[#ececef] mb-2">{name}</h3>
            <p className="text-sm text-[#8c8c95]">{description}</p>
        </div>
    );
};

// ============================================
// 3D TILT CARD COMPONENT
// ============================================

const TiltCard3D = ({ children }) => {
    const cardRef = useRef(null);
    const [tiltStyle, setTiltStyle] = useState({
        transform: 'perspective(1000px) rotateX(0deg) rotateY(0deg)',
        transition: 'transform 0.1s ease-out'
    });

    const handleMouseMove = (e) => {
        if (!cardRef.current) return;

        const card = cardRef.current;
        const rect = card.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;

        // Calculate mouse position relative to card center
        const mouseX = e.clientX - centerX;
        const mouseY = e.clientY - centerY;

        // Calculate rotation (max 15 degrees)
        const maxTilt = 15;
        const rotateY = (mouseX / (rect.width / 2)) * maxTilt;
        const rotateX = -(mouseY / (rect.height / 2)) * maxTilt;

        setTiltStyle({
            transform: `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale3d(1.02, 1.02, 1.02)`,
            transition: 'transform 0.1s ease-out'
        });
    };

    const handleMouseLeave = () => {
        setTiltStyle({
            transform: 'perspective(1000px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)',
            transition: 'transform 0.4s ease-out'
        });
    };

    return (
        <div
            ref={cardRef}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            style={{
                ...tiltStyle,
                transformStyle: 'preserve-3d',
            }}
            className="relative cursor-pointer"
        >
            {children}
        </div>
    );
};

// ============================================
// INTERACTIVE ONBOARDING TUTORIAL COMPONENT
// ============================================

// Enhanced step indicator with progress connection
const StepIndicator = ({ icon: Icon, title, color = 'emerald', index, isActive, isCompleted, onClick, isLast }) => {
    const colorClasses = {
        emerald: { bg: 'bg-[#57ab5a]', ring: 'ring-[#57ab5a]/30', text: 'text-[#5fbf62]' },
        blue: { bg: 'bg-[#5b9dff]', ring: 'ring-[#5b9dff]/30', text: 'text-[#5b9dff]' },
        purple: { bg: 'bg-[#a77ef0]', ring: 'ring-[#a77ef0]/30', text: 'text-[#a77ef0]' },
        orange: { bg: 'bg-orange-500', ring: 'ring-orange-500/30', text: 'text-orange-400' },
        amber: { bg: 'bg-[#e3a72f]', ring: 'ring-[#e3a72f]/30', text: 'text-[#e3a72f]' },
        cyan: { bg: 'bg-[#5fbf62]', ring: 'ring-[#5fbf62]/30', text: 'text-[#5fbf62]' },
    };

    const c = colorClasses[color];

    return (
        <div className="flex items-center">
            <motion.button
                onClick={onClick}
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.95 }}
                className="flex flex-col items-center gap-2 relative"
            >
                {/* Step circle */}
                <div className={`relative w-14 h-14 rounded-full flex items-center justify-center transition-all duration-300 ${isActive
                    ? `${c.bg} ring-4 ${c.ring} shadow-lg`
                    : isCompleted
                        ? `${c.bg} opacity-80`
                        : 'bg-[#17171b] border-2 border-white/[0.14]'
                    }`}>
                    <Icon className={`w-6 h-6 ${isActive || isCompleted ? 'text-black' : c.text}`} />
                    {isActive && (
                        <motion.div
                            className={`absolute inset-0 rounded-full ${c.bg} opacity-30`}
                            animate={{ scale: [1, 1.2, 1] }}
                            transition={{ duration: 2, repeat: Infinity }}
                        />
                    )}
                </div>
                {/* Label */}
                <div className="text-center w-20">
                    <div className={`text-xs font-semibold ${isActive ? 'text-[#ececef]' : isCompleted ? c.text : 'text-[#6b6b74]'}`}>
                        {title}
                    </div>
                </div>
            </motion.button>

            {/* Connection line */}
            {!isLast && (
                <div className="w-8 h-0.5 mx-1 relative -top-3">
                    <div className="absolute inset-0 bg-[#26262c] rounded-full" />
                    <motion.div
                        className={`absolute inset-0 ${c.bg} rounded-full origin-left`}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: isCompleted ? 1 : 0 }}
                        transition={{ duration: 0.3 }}
                    />
                </div>
            )}
        </div>
    );
};


// Typing animation component
const TypewriterText = ({ text, delay = 0 }) => {
    const [displayText, setDisplayText] = useState('');
    const [started, setStarted] = useState(false);

    useEffect(() => {
        const startTimer = setTimeout(() => setStarted(true), delay);
        return () => clearTimeout(startTimer);
    }, [delay]);

    useEffect(() => {
        if (!started) return;
        let currentIndex = 0;
        const interval = setInterval(() => {
            if (currentIndex <= text.length) {
                setDisplayText(text.slice(0, currentIndex));
                currentIndex++;
            } else {
                clearInterval(interval);
            }
        }, 30);
        return () => clearInterval(interval);
    }, [text, started]);

    return (
        <span>
            {displayText}
            {displayText.length < text.length && started && (
                <span className="inline-block w-2 h-4 bg-[#5fbf62] ml-0.5 animate-pulse" />
            )}
        </span>
    );
};

// Confetti celebration component
const Confetti = ({ show }) => {
    const colors = ['#57ab5a', '#5b9dff', '#a77ef0', '#e3a72f', '#6ea8ff', '#5fbf62'];

    if (!show) return null;

    return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden z-50">
            {Array.from({ length: 50 }).map((_, i) => (
                <motion.div
                    key={i}
                    initial={{
                        opacity: 1,
                        y: -20,
                        x: `${Math.random() * 100}%`,
                        rotate: 0,
                        scale: Math.random() * 0.5 + 0.5
                    }}
                    animate={{
                        opacity: 0,
                        y: '100vh',
                        rotate: Math.random() * 720 - 360,
                    }}
                    transition={{
                        duration: Math.random() * 2 + 2,
                        delay: Math.random() * 0.5,
                        ease: 'easeOut'
                    }}
                    className="absolute w-3 h-3 rounded-sm"
                    style={{ backgroundColor: colors[i % colors.length] }}
                />
            ))}
        </div>
    );
};

// Interactive Demo Simulation
const InteractiveDemo = ({ role, step }) => {
    const contributorSteps = [
        {
            content: (
                <div className="space-y-4">
                    <div className="text-center">
                        <motion.div
                            animate={{ scale: [1, 1.05, 1] }}
                            transition={{ repeat: Infinity, duration: 2 }}
                            className="w-20 h-20 mx-auto mb-4 rounded-full bg-gradient-to-br from-[#57ab5a] to-[#5fbf62] flex items-center justify-center"
                        >
                            <Github className="w-10 h-10 text-black" />
                        </motion.div>
                        <h4 className="text-[#ececef] font-semibold mb-2">Connect Your GitHub</h4>
                        <p className="text-[#8c8c95] text-sm mb-4">One-click secure authentication</p>
                        <motion.button
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                            className="px-6 py-3 bg-white text-black font-semibold rounded-xl flex items-center gap-2 mx-auto"
                        >
                            <Github className="w-5 h-5" />
                            Authorize OpenTriage
                        </motion.button>
                    </div>
                </div>
            )
        },
        {
            content: (
                <div className="space-y-4">
                    <div className="flex items-center gap-2 p-3 bg-[#17171b] rounded-lg border border-white/[0.14]">
                        <Link className="w-5 h-5 text-[#8c8c95]" />
                        <span className="text-[#b9b9c1]"><TypewriterText text="https://github.com/facebook/react" /></span>
                    </div>
                    <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 1.5 }}
                        className="flex items-center gap-3 p-4 bg-[#17171b]/50 rounded-xl border border-[#57ab5a]/30"
                    >
                        <div className="w-12 h-12 rounded-lg bg-[#5b9dff]/20 flex items-center justify-center">
                            <FolderPlus className="w-6 h-6 text-[#5b9dff]" />
                        </div>
                        <div className="flex-1">
                            <div className="text-[#ececef] font-semibold">facebook/react</div>
                            <div className="text-[#8c8c95] text-sm">A JavaScript library for building UIs</div>
                        </div>
                        <motion.div
                            animate={{ scale: [1, 1.1, 1] }}
                            transition={{ repeat: Infinity, duration: 1.5 }}
                            className="px-4 py-2 bg-[#57ab5a] text-black font-semibold rounded-lg"
                        >
                            Add Project
                        </motion.div>
                    </motion.div>
                </div>
            )
        },
        {
            content: (
                <div className="space-y-3">
                    {[
                        { title: 'Fix memory leak in useEffect', labels: ['bug', 'good first issue'], comments: 12 },
                        { title: 'Add TypeScript types for hooks', labels: ['enhancement', 'help wanted'], comments: 8 },
                        { title: 'Update docs for Suspense', labels: ['documentation'], comments: 3 },
                    ].map((issue, i) => (
                        <motion.div
                            key={i}
                            initial={{ opacity: 0, x: -20 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: i * 0.2 }}
                            whileHover={{ x: 5, backgroundColor: 'rgba(87, 171, 90, 0.1)' }}
                            className="flex items-center gap-3 p-3 bg-[#17171b]/50 rounded-lg border border-white/10 cursor-pointer transition-all"
                        >
                            <div className={`w-3 h-3 rounded-full ${i === 0 ? 'bg-[#5fbf62]' : 'bg-[#6b6b74]'}`} />
                            <div className="flex-1">
                                <div className="text-[#ececef] text-sm font-medium">{issue.title}</div>
                                <div className="flex gap-2 mt-1">
                                    {issue.labels.map((label, j) => (
                                        <span key={j} className="px-2 py-0.5 bg-[#5b9dff]/20 text-[#5b9dff] text-xs rounded-full">
                                            {label}
                                        </span>
                                    ))}
                                </div>
                            </div>
                            <div className="text-[#6b6b74] text-sm flex items-center gap-1">
                                <MessageSquare className="w-4 h-4" /> {issue.comments}
                            </div>
                        </motion.div>
                    ))}
                </div>
            )
        },
        {
            content: (
                <div className="space-y-4">
                    <div className="flex items-start gap-3">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#5b9dff] to-[#a77ef0] flex items-center justify-center flex-shrink-0">
                            <Bot className="w-4 h-4 text-[#ececef]" />
                        </div>
                        <div className="flex-1 p-4 bg-[#17171b]/80 rounded-2xl rounded-tl-none">
                            <div className="text-[#b9b9c1] text-sm">
                                <TypewriterText text="I've analyzed the codebase. The memory leak occurs in the cleanup function. Here's a suggested fix..." delay={500} />
                            </div>
                        </div>
                    </div>
                    <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 2.5 }}
                        className="ml-11 p-3 bg-[#57ab5a]/10 rounded-lg border border-[#57ab5a]/30"
                    >
                        <div className="text-xs text-[#5fbf62] mb-2">AI Suggested Code</div>
                        <code className="text-sm text-[#b9b9c1] font-mono block">
                            useEffect(() =&gt; {'{'}<br />
                            &nbsp;&nbsp;const sub = subscribe();<br />
                            &nbsp;&nbsp;return () =&gt; sub.cleanup();<br />
                            {'}'}, [deps]);
                        </code>
                    </motion.div>
                </div>
            )
        },
        {
            content: (
                <div className="space-y-3">
                    <div className="flex items-start gap-3">
                        <div className="w-8 h-8 rounded-full bg-[#26262c] flex items-center justify-center">
                            <User className="w-4 h-4 text-[#b9b9c1]" />
                        </div>
                        <div className="p-3 bg-[#26262c]/50 rounded-2xl rounded-tl-none">
                            <p className="text-[#ececef] text-sm">How does the reconciler work?</p>
                        </div>
                    </div>
                    <div className="flex items-start gap-3">
                        <div className="w-8 h-8 rounded-full bg-[#4a944d] flex items-center justify-center flex-shrink-0">
                            <Sparkles className="w-4 h-4 text-[#ececef]" />
                        </div>
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="flex-1 p-4 bg-[#17171b]/80 rounded-2xl rounded-tl-none border border-[#a77ef0]/20"
                        >
                            <div className="text-[#b9b9c1] text-sm leading-relaxed">
                                <TypewriterText text="React's reconciliation uses a 'diffing' algorithm to compare Virtual DOM trees. It updates only changed elements for optimal performance!" delay={300} />
                            </div>
                        </motion.div>
                    </div>
                </div>
            )
        },
        {
            content: (
                <div className="text-center">
                    <motion.div
                        initial={{ scale: 0, rotate: -180 }}
                        animate={{ scale: 1, rotate: 0 }}
                        transition={{ type: 'spring', damping: 10 }}
                        className="relative inline-block mb-4"
                    >
                        <div className="w-24 h-24 rounded-full bg-gradient-to-br from-yellow-500 via-orange-500 to-[#f0605a] flex items-center justify-center">
                            <Trophy className="w-12 h-12 text-[#ececef]" />
                        </div>
                        <motion.div
                            animate={{ scale: [1, 1.2, 1] }}
                            transition={{ repeat: Infinity, duration: 1 }}
                            className="absolute -top-1 -right-1 w-8 h-8 bg-[#57ab5a] rounded-full flex items-center justify-center text-black font-bold text-sm"
                        >
                            +1
                        </motion.div>
                    </motion.div>
                    <h4 className="text-[#ececef] font-bold text-lg mb-1">First Contribution!</h4>
                    <p className="text-[#8c8c95] text-sm mb-4">You earned your first badge</p>
                    <div className="flex gap-3 justify-center flex-wrap">
                        {['3 day streak', '150 XP', 'Level 2'].map((stat, i) => (
                            <motion.div
                                key={i}
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.5 + i * 0.1 }}
                                className="px-3 py-2 bg-[#17171b] rounded-lg text-sm text-[#ececef]"
                            >
                                {stat}
                            </motion.div>
                        ))}
                    </div>
                </div>
            )
        }
    ];

    const maintainerSteps = [
        contributorSteps[0],
        {
            content: (
                <div className="space-y-3">
                    <div className="text-xs text-[#6b6b74] mb-2">Syncing your repositories...</div>
                    {['awesome-project', 'react-toolkit', 'node-api'].map((repo, i) => (
                        <motion.div
                            key={i}
                            initial={{ opacity: 0, x: -30 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: i * 0.3 }}
                            className="flex items-center gap-3 p-3 bg-[#17171b]/50 rounded-lg border border-white/10"
                        >
                            <motion.div
                                initial={{ scale: 0 }}
                                animate={{ scale: 1 }}
                                transition={{ delay: i * 0.3 + 0.2, type: 'spring' }}
                                className="w-10 h-10 rounded-lg bg-[#5b9dff]/20 flex items-center justify-center"
                            >
                                <FolderPlus className="w-5 h-5 text-[#5b9dff]" />
                            </motion.div>
                            <div className="flex-1">
                                <div className="text-[#ececef] font-medium">{repo}</div>
                                <div className="text-[#6b6b74] text-xs">{Math.floor(Math.random() * 50 + 10)} open issues</div>
                            </div>
                            <motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ delay: i * 0.3 + 0.4 }}
                            >
                                <Check className="w-5 h-5 text-[#5fbf62]" />
                            </motion.div>
                        </motion.div>
                    ))}
                </div>
            )
        },
        {
            content: (
                <div className="p-4 bg-[#17171b]/50 rounded-xl border border-[#a77ef0]/30">
                    <div className="flex items-center gap-3 mb-4">
                        <GitPullRequest className="w-6 h-6 text-[#a77ef0]" />
                        <div>
                            <div className="text-[#ececef] font-semibold">#127 – Add dark mode</div>
                            <div className="text-[#8c8c95] text-xs">+312 -45 • 8 files</div>
                        </div>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                        {[
                            { label: 'Quality', value: 92, color: '#57ab5a' },
                            { label: 'Tests', value: 85, color: '#5b9dff' },
                            { label: 'Security', value: 100, color: '#a77ef0' },
                        ].map((metric, i) => (
                            <div key={i} className="text-center">
                                <div className="h-2 bg-[#26262c] rounded-full overflow-hidden mb-2">
                                    <motion.div
                                        initial={{ width: 0 }}
                                        animate={{ width: `${metric.value}%` }}
                                        transition={{ delay: i * 0.2 + 0.3, duration: 0.8 }}
                                        className="h-full"
                                        style={{ backgroundColor: metric.color }}
                                    />
                                </div>
                                <div className="text-[#8c8c95] text-xs">{metric.label}</div>
                                <div className="text-[#ececef] font-semibold">{metric.value}%</div>
                            </div>
                        ))}
                    </div>
                </div>
            )
        },
        {
            content: (
                <div className="p-4 bg-gradient-to-br from-orange-500/10 to-yellow-500/10 rounded-xl border border-orange-500/30">
                    <div className="flex items-center gap-2 mb-3">
                        <Sparkles className="w-5 h-5 text-orange-400" />
                        <span className="text-orange-400 font-semibold text-sm">AI Summary</span>
                    </div>
                    <div className="text-[#ececef] text-sm leading-relaxed">
                        <TypewriterText text="This PR implements dark mode using CSS variables and React Context. All tests pass. Ready for review!" delay={300} />
                    </div>
                </div>
            )
        },
        {
            content: (
                <div className="space-y-3">
                    <div className="text-xs text-[#6b6b74] mb-2">Quick Response Templates</div>
                    {[
                        { icon: Check, label: 'LGTM', text: 'Looks good! Great work.' },
                        { icon: Settings, label: 'Minor Changes', text: 'Just a few tweaks needed.' },
                        { icon: FileText, label: 'Need Tests', text: 'Please add tests.' },
                    ].map((template, i) => (
                        <motion.div
                            key={i}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: i * 0.15 }}
                            whileHover={{ scale: 1.02, x: 5 }}
                            className="flex items-center gap-3 p-3 bg-[#17171b]/50 rounded-lg border border-white/10 cursor-pointer hover:border-[#5fbf62]/30 transition-all"
                        >
                            <template.icon className="w-5 h-5 text-[#5fbf62]" />
                            <div className="flex-1">
                                <div className="text-[#ececef] text-sm font-medium">{template.label}</div>
                                <div className="text-[#8c8c95] text-xs">{template.text}</div>
                            </div>
                            <Send className="w-4 h-4 text-[#6b6b74]" />
                        </motion.div>
                    ))}
                </div>
            )
        },
        {
            content: (
                <div className="space-y-4">
                    <div className="flex items-center justify-between p-3 bg-[#57ab5a]/10 rounded-lg border border-[#57ab5a]/30">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#57ab5a] to-[#5fbf62] flex items-center justify-center">
                                <User className="w-5 h-5 text-black" />
                            </div>
                            <div>
                                <div className="text-[#ececef] font-medium">Alex Chen</div>
                                <div className="text-[#5fbf62] text-xs">3 PRs merged</div>
                            </div>
                        </div>
                        <motion.span
                            animate={{ scale: [1, 1.1, 1] }}
                            transition={{ repeat: Infinity, duration: 1.5 }}
                            className="px-3 py-1 bg-[#57ab5a] text-black text-xs font-bold rounded-full"
                        >
                            Top Contributor
                        </motion.span>
                    </div>
                    <div className="grid grid-cols-3 gap-3 text-center">
                        {[{ value: '24', label: 'Open PRs' }, { value: '156', label: 'This month' }, { value: '98%', label: 'Response' }].map((stat, i) => (
                            <div key={i} className="p-3 bg-[#17171b]/50 rounded-lg">
                                <div className="text-[#ececef] font-bold text-xl">{stat.value}</div>
                                <div className="text-[#8c8c95] text-xs">{stat.label}</div>
                            </div>
                        ))}
                    </div>
                </div>
            )
        }
    ];

    const steps = role === 'contributor' ? contributorSteps : maintainerSteps;

    return (
        <div className="relative min-h-[350px] bg-[#0f0f12]/70 rounded-2xl p-6 border border-white/10 overflow-hidden">
            <motion.div
                animate={{
                    background: [
                        'radial-gradient(circle at 20% 50%, rgba(87, 171, 90, 0.08) 0%, transparent 50%)',
                        'radial-gradient(circle at 80% 50%, rgba(91, 157, 255, 0.08) 0%, transparent 50%)',
                        'radial-gradient(circle at 20% 50%, rgba(87, 171, 90, 0.08) 0%, transparent 50%)',
                    ]
                }}
                transition={{ duration: 6, repeat: Infinity }}
                className="absolute inset-0 pointer-events-none"
            />

            <div className="relative z-10">
                <div className="flex items-center justify-between mb-4">
                    <div className="text-xs text-[#6b6b74] uppercase tracking-wider flex items-center gap-2">
                        <Play className="w-4 h-4 text-[#5fbf62]" />
                        Interactive Demo
                    </div>
                    <div className="text-xs text-[#6b6b74]">Step {step + 1} / {steps.length}</div>
                </div>

                <div className="h-1 bg-[#17171b] rounded-full mb-6 overflow-hidden">
                    <motion.div
                        className="h-full bg-gradient-to-r from-[#57ab5a] via-[#5b9dff] to-[#a77ef0]"
                        initial={{ width: 0 }}
                        animate={{ width: `${((step + 1) / steps.length) * 100}%` }}
                        transition={{ duration: 0.5 }}
                    />
                </div>

                <AnimatePresence mode="wait">
                    <motion.div
                        key={`${role}-${step}`}
                        initial={{ opacity: 0, x: 30 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -30 }}
                        transition={{ duration: 0.3 }}
                    >
                        {steps[step]?.content}
                    </motion.div>
                </AnimatePresence>
            </div>
        </div>
    );
};

const OnboardingTutorial = () => {
    const [activeTab, setActiveTab] = useState('contributor');
    const [activeStep, setActiveStep] = useState(0);
    const [isAutoPlaying, setIsAutoPlaying] = useState(false);
    const [showConfetti, setShowConfetti] = useState(false);

    const contributorSteps = [
        { icon: Github, title: 'Connect GitHub', description: 'Sign in securely with OAuth', color: 'emerald' },
        { icon: Link, title: 'Add Repository', description: 'Paste a repo link to explore', color: 'blue' },
        { icon: Search, title: 'Browse Issues', description: 'Find issues to contribute to', color: 'purple' },
        { icon: Bot, title: 'AI Assistance', description: 'Get smart code suggestions', color: 'orange' },
        { icon: MessageCircle, title: 'Project Chat', description: 'Ask questions about the code', color: 'cyan' },
        { icon: Trophy, title: 'Earn Badges', description: 'Track your achievements', color: 'amber' },
    ];

    const maintainerSteps = [
        { icon: Github, title: 'Connect GitHub', description: 'Sign in securely with OAuth', color: 'emerald' },
        { icon: FolderPlus, title: 'Sync Repos', description: 'Import your repositories', color: 'blue' },
        { icon: GitPullRequest, title: 'Analyze PRs', description: 'AI-powered PR analysis', color: 'purple' },
        { icon: FileText, title: 'PR Summaries', description: 'Instant AI summaries', color: 'orange' },
        { icon: Send, title: 'Quick Replies', description: 'Template responses', color: 'cyan' },
        { icon: Users, title: 'Manage Team', description: 'Organize contributors', color: 'amber' },
    ];

    const steps = activeTab === 'contributor' ? contributorSteps : maintainerSteps;

    useEffect(() => {
        if (isAutoPlaying) {
            const timer = setTimeout(() => {
                if (activeStep < steps.length - 1) {
                    setActiveStep(prev => prev + 1);
                } else {
                    setIsAutoPlaying(false);
                    setShowConfetti(true);
                    setTimeout(() => setShowConfetti(false), 3000);
                }
            }, 3000);
            return () => clearTimeout(timer);
        }
    }, [isAutoPlaying, activeStep, steps.length]);

    useEffect(() => {
        setActiveStep(0);
        setIsAutoPlaying(false);
    }, [activeTab]);

    const handleLogin = () => {
        window.location.href = GITHUB_LOGIN_URL;
    };

    return (
        <section className="py-24 px-4 bg-[#050506] relative overflow-hidden">
            <Confetti show={showConfetti} />

            <div className="absolute inset-0 pointer-events-none">
                {Array.from({ length: 15 }).map((_, i) => (
                    <motion.div
                        key={i}
                        className="absolute w-1 h-1 bg-[#57ab5a]/30 rounded-full"
                        style={{ left: `${Math.random() * 100}%`, top: `${Math.random() * 100}%` }}
                        animate={{
                            y: [0, -100, 0],
                            opacity: [0.3, 0.6, 0.3]
                        }}
                        transition={{
                            duration: Math.random() * 8 + 6,
                            repeat: Infinity,
                            delay: Math.random() * 3
                        }}
                    />
                ))}
            </div>

            <div className="max-w-6xl mx-auto relative z-10">
                <SectionTitle
                    badge="INTERACTIVE TUTORIAL"
                    badgeColor="green"
                    title="Experience OpenTriage"
                    subtitle="Explore sample scenarios with illustrative data. Live tools depend on your workspace and settings."
                />

                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-12">
                    <motion.button
                        onClick={handleLogin}
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        className="flex items-center gap-3 px-6 py-3 bg-gradient-to-r from-[#57ab5a] to-[#5fbf62] text-black rounded-xl font-semibold shadow-lg shadow-[#57ab5a]/20"
                    >
                        <Github className="w-5 h-5" />
                        Start Contributing Now
                        <ArrowRight className="w-5 h-5" />
                    </motion.button>
                </div>

                <div className="flex justify-center mb-8">
                    <div className="inline-flex p-1.5 bg-[#0f0f12]/80 backdrop-blur-sm rounded-2xl border border-white/10">
                        <motion.button
                            onClick={() => setActiveTab('contributor')}
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            className={`flex items-center gap-2 px-6 py-3 rounded-xl font-medium transition-all ${activeTab === 'contributor'
                                ? 'bg-gradient-to-r from-[#57ab5a] to-[#4a944d] text-black shadow-lg shadow-[#57ab5a]/30'
                                : 'text-[#8c8c95] hover:text-[#ececef]'
                                }`}
                        >
                            <Code2 className="w-5 h-5" />
                            Contributor
                        </motion.button>
                        <motion.button
                            onClick={() => setActiveTab('maintainer')}
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            className={`flex items-center gap-2 px-6 py-3 rounded-xl font-medium transition-all ${activeTab === 'maintainer'
                                ? 'bg-gradient-to-r from-[#5b9dff] to-[#5b9dff] text-black shadow-lg shadow-[#5b9dff]/30'
                                : 'text-[#8c8c95] hover:text-[#ececef]'
                                }`}
                        >
                            <Settings className="w-5 h-5" />
                            Maintainer
                        </motion.button>
                    </div>
                </div>

                {/* Horizontal Stepper */}
                <div className="mb-10">
                    {/* Progress bar */}
                    <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center gap-3">
                            <div className="w-2 h-2 rounded-full bg-[#57ab5a]" />
                            <span className="text-[#8c8c95] text-sm">Step {activeStep + 1} of {steps.length}</span>
                        </div>
                        <motion.button
                            onClick={() => { setActiveStep(0); setIsAutoPlaying(true); }}
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${isAutoPlaying
                                ? 'bg-[#57ab5a]/20 text-[#5fbf62] border border-[#57ab5a]/30'
                                : 'bg-[#17171b] text-[#b9b9c1] hover:bg-[#26262c]'
                                }`}
                        >
                            <Play className="w-4 h-4" />
                            {isAutoPlaying ? 'Playing...' : 'Auto Play'}
                        </motion.button>
                    </div>

                    {/* Steps Row - Centered */}
                    <div className="flex justify-center gap-0 overflow-x-auto pb-4 scrollbar-hide">
                        {steps.map((step, idx) => (
                            <StepIndicator
                                key={idx}
                                {...step}
                                index={idx}
                                isActive={activeStep === idx}
                                isCompleted={activeStep > idx}
                                isLast={idx === steps.length - 1}
                                onClick={() => { setActiveStep(idx); setIsAutoPlaying(false); }}
                            />
                        ))}
                    </div>
                </div>

                {/* Demo Panel */}
                <div className="max-w-3xl mx-auto">
                    <InteractiveDemo role={activeTab} step={activeStep} />

                    <div className="flex gap-3 mt-4">
                        <motion.button
                            onClick={() => setActiveStep(prev => Math.max(0, prev - 1))}
                            disabled={activeStep === 0}
                            whileHover={{ scale: activeStep === 0 ? 1 : 1.05 }}
                            whileTap={{ scale: activeStep === 0 ? 1 : 0.95 }}
                            className="flex-1 py-3 bg-[#17171b] text-[#b9b9c1] rounded-xl font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#26262c] transition-all"
                        >
                            Previous
                        </motion.button>
                        <motion.button
                            onClick={() => {
                                if (activeStep === steps.length - 1) {
                                    setShowConfetti(true);
                                    setTimeout(() => setShowConfetti(false), 3000);
                                } else {
                                    setActiveStep(prev => Math.min(steps.length - 1, prev + 1));
                                }
                            }}
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                            className={`flex-1 py-3 rounded-xl font-medium transition-all ${activeStep === steps.length - 1
                                ? 'bg-gradient-to-r from-[#57ab5a] to-[#5fbf62] text-black'
                                : 'bg-[#57ab5a] text-black hover:bg-[#5fbf62]'
                                }`}
                        >
                            {activeStep === steps.length - 1 ? 'Complete' : 'Next'}
                        </motion.button>
                    </div>
                </div>
            </div>
        </section>
    );
};





// ============================================
// MAIN LANDING PAGE COMPONENT
// ============================================

const LandingPage = () => {
    const navigate = useNavigate();
    const { user, role } = useAuthStore();
    // Enable scrolling on mount, disable on unmount
    useEffect(() => {
        document.documentElement.style.overflow = 'auto';
        document.body.style.overflow = 'auto';
        document.getElementById('root').style.overflow = 'auto';
        document.getElementById('root').style.height = 'auto';

        return () => {
            document.documentElement.style.overflow = '';
            document.body.style.overflow = '';
            document.getElementById('root').style.overflow = '';
            document.getElementById('root').style.height = '';
        };
    }, []);

    const handleLogin = () => {
        window.location.href = GITHUB_LOGIN_URL;
    };

    // In-app navigation, so the page fades over instead of reloading the app.
    const goToDashboard = () => {
        navigate('/dashboard');
    };

    const scrollToSection = (e, sectionId) => {
        e.preventDefault();
        const element = document.getElementById(sectionId);
        if (element) {
            element.scrollIntoView({ behavior: 'smooth' });
        }
    };

    // Data
    const features = [
        { icon: Search, title: 'Find an issue', description: 'Search by language, label or repository. See which issues fit your goals and why.' },
        { icon: Users, title: 'Check before you start', description: 'See existing claims, related pull requests and how recently maintainers responded.' },
        { icon: BarChart3, title: 'Track your progress', description: 'Follow your merged pull requests, reviews and contribution milestones.' },
        { icon: GitPullRequest, title: 'Manage reviews', description: 'See who is waiting, which claims have stalled and what needs a maintainer next.' },
    ];

    const aiTechnologies = [
        { icon: Compass, name: 'No key required', description: 'Find work, check availability and triage with GitHub data.', color: 'green' },
        { icon: Cpu, name: 'On your device', description: 'Draft a small fix in a supported browser with an installed model.', color: 'blue' },
        { icon: Bot, name: 'Your own provider', description: 'Choose a model in Settings. Your provider may charge for requests.', color: 'purple' },
        { icon: Workflow, name: 'Local workshop', description: 'Approve Claude Code sessions and project tests in your terminal.', color: 'orange' },
    ];

    return (
        <div className="ot bg-[#050506] min-h-screen">
            {/* Header */}
            <header className="fixed top-0 left-0 right-0 z-50 bg-[#050506]/95 backdrop-blur-md border-b border-white/[0.06]">
                <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <Logo size="sm" />
                        <span className="text-lg font-bold text-[#ececef]">OpenTriage</span>
                    </div>
                    <nav className="hidden md:flex items-center gap-6 text-sm">
                        <a href="#features" onClick={(e) => scrollToSection(e, 'features')} className="text-[#8c8c95] hover:text-[#ececef] transition-colors">Features</a>
                        <a href="#how-it-works" onClick={(e) => scrollToSection(e, 'how-it-works')} className="text-[#8c8c95] hover:text-[#ececef] transition-colors">How it Works</a>
                        <a href="#contribute" onClick={(e) => scrollToSection(e, 'contribute')} className="text-[#8c8c95] hover:text-[#ececef] transition-colors">Contribute</a>
                    </nav>
                    {user ? (
                        <div className="flex items-center gap-3">
                            <img
                                src={user.avatarUrl || 'https://github.com/ghost.png'}
                                alt={user.username}
                                className="w-8 h-8 rounded-full border border-white/[0.14]"
                            />
                            <span className="text-[#ececef] text-sm font-medium hidden sm:inline">{user.username}</span>
                            <button
                                onClick={goToDashboard}
                                className="flex items-center gap-2 px-4 py-2 bg-[#57ab5a] hover:bg-[#4a944d] text-black rounded-lg font-medium transition-colors"
                            >
                                <ArrowRight className="w-4 h-4" />
                                Go to Dashboard
                            </button>
                        </div>
                    ) : (
                        <button onClick={handleLogin} className="flex items-center gap-2 px-4 py-2 bg-[#57ab5a] hover:bg-[#4a944d] text-black rounded-lg font-medium transition-colors">
                            <Github className="w-4 h-4" />
                            Sign In
                        </button>
                    )}
                </div>
            </header>

            {/* Hero Section - Like Reference Image */}
            <section className="relative min-h-screen flex items-center pt-20 overflow-hidden">
                {/* Background decorative arcs */}
                <div className="absolute inset-0 pointer-events-none overflow-hidden">
                    {/* Red arc */}
                    <div
                        className="absolute"
                        style={{
                            top: '-10%',
                            left: '-20%',
                            width: '80%',
                            height: '120%',
                            border: '2px solid rgba(239, 68, 68, 0.3)',
                            borderRadius: '50%',
                            transform: 'rotate(-15deg)',
                        }}
                    />
                    {/* Teal arc */}
                    <div
                        className="absolute"
                        style={{
                            top: '20%',
                            right: '-30%',
                            width: '90%',
                            height: '100%',
                            border: '2px solid rgba(45, 212, 191, 0.25)',
                            borderRadius: '50%',
                            transform: 'rotate(10deg)',
                        }}
                    />
                </div>

                <div className="max-w-7xl mx-auto px-6 md:px-12 w-full grid lg:grid-cols-2 gap-12 items-center relative z-10">
                    {/* Left Content */}
                    <div className="order-2 lg:order-1">
                        <div className="flex items-center gap-4 mb-8">
                            <Logo size={64} animated className="text-[#b9b9c1]" />
                            <span className="text-5xl md:text-6xl font-bold text-[#ececef] tracking-tight">OpenTriage</span>
                        </div>
                        <h1 className="text-2xl md:text-3xl text-[#b9b9c1] mb-4 font-medium leading-snug">
                            Grow in open source, <span className="text-[#5fbf62]">one clear next step a day.</span>
                        </h1>
                        <p className="text-lg text-[#8c8c95] mb-10 leading-relaxed max-w-xl">
                            OpenTriage sorts your pull requests, the people waiting on you and the best issue to pick next into one short list, so contributors grow steadily and maintainers keep their community moving.
                        </p>
                        <div className="flex flex-col sm:flex-row gap-4 mb-10">
                            <button onClick={handleLogin} className="flex items-center justify-center gap-2 px-8 py-4 bg-white hover:bg-[#ececef] text-black rounded-xl font-semibold transition-all text-lg">
                                <Github className="w-5 h-5" />
                                Get Started with GitHub
                                <ArrowRight className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="flex items-center gap-8 text-sm text-[#6b6b74]">
                            <div className="flex items-center gap-2"><Shield className="w-4 h-4" /><span>GitHub sign-in</span></div>
                            <div className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /><span>MIT licensed</span></div>
                            <div className="flex items-center gap-2"><Clock className="w-4 h-4" /><span>AI optional</span></div>
                        </div>
                    </div>

                    {/* Right - Dashboard Preview with 3D Tilt */}
                    <div className="relative order-1 lg:order-2 hidden lg:block">
                        <TiltCard3D>
                            {/* Glow effect */}
                            <div
                                className="absolute inset-0 blur-3xl opacity-30 pointer-events-none"
                                style={{
                                    background: 'linear-gradient(135deg, rgba(87, 171, 90, 0.4) 0%, rgba(91, 157, 255, 0.3) 100%)',
                                    transform: 'scale(1.2)'
                                }}
                            />
                            {/* Dashboard frame */}
                            <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-white/10">
                                <div className="bg-[#0f0f12] p-1">
                                    {/* Browser bar */}
                                    <div className="flex items-center gap-2 px-3 py-2 bg-[#17171b]/50 rounded-t-lg">
                                        <div className="flex gap-1.5">
                                            <div className="w-3 h-3 rounded-full bg-red-500/80" />
                                            <div className="w-3 h-3 rounded-full bg-yellow-500/80" />
                                            <div className="w-3 h-3 rounded-full bg-green-500/80" />
                                        </div>
                                        <div className="flex-1 mx-4">
                                            <div className="h-6 bg-[#26262c]/50 rounded-md flex items-center px-3">
                                                <span className="text-xs text-[#6b6b74]">open-triage.vercel.app/dashboard</span>
                                            </div>
                                        </div>
                                    </div>
                                    <img src="/dashboard-preview.png" alt="OpenTriage Dashboard" className="w-full h-auto rounded-b-lg" />
                                </div>
                            </div>
                        </TiltCard3D>
                    </div>
                </div>
            </section>

            {/* Features */}
            <section id="features" className="py-24 px-4 scroll-mt-20">
                <div className="max-w-6xl mx-auto">
                    <SectionTitle badge="FEATURES" badgeColor="green" title="Everything You Need" subtitle="Tools for maintainers and contributors to streamline collaboration." />
                    <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
                        {features.map((f, idx) => <FeatureCard key={idx} {...f} />)}
                    </div>
                </div>
            </section>

            {/* Onboarding Tutorial - How it Works */}
            <div id="how-it-works" className="scroll-mt-20">
                <OnboardingTutorial />
            </div>

            {/* Optional AI */}
            <section id="ai-tech" className="py-24 px-4 scroll-mt-20">
                <div className="max-w-6xl mx-auto">
                    <SectionTitle badge="OPTIONAL AI" badgeColor="blue" title="Choose how to work" subtitle="Start with GitHub. Add a model when you need one." />
                    <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
                        {aiTechnologies.map((t, idx) => <AITechCard key={idx} {...t} />)}
                    </div>
                    <div className="mt-12 p-6 bg-[#0f0f12]/50 border border-white/10 rounded-xl flex flex-col md:flex-row items-center justify-between gap-6">
                        <div>
                            <h3 className="text-xl font-semibold text-[#ececef] mb-2">Review every suggestion</h3>
                            <p className="text-[#8c8c95] max-w-2xl">
                                Quick Fix drafts code and a regression test. Run the test in your checkout before opening a pull request.
                            </p>
                        </div>
                        <a href="https://github.com/CosmicMagnetar/openTriage" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 px-6 py-3 bg-[#5b9dff] text-[#ececef] rounded-lg font-medium whitespace-nowrap hover:bg-[#5b9dff] transition-colors">
                            <Github className="w-5 h-5" />
                            View on GitHub
                        </a>
                    </div>
                </div>
            </section>

            {/* Contribute */}
            <section id="contribute" className="py-24 px-4 scroll-mt-20 bg-[#0f0f12]/30">
                <div className="max-w-6xl mx-auto">
                    <SectionTitle badge="CONTRIBUTE" badgeColor="green" title="Join the Community" subtitle="OpenTriage is open source. We welcome contributions!" />
                    <div className="grid md:grid-cols-3 gap-6">
                        <a href="https://github.com/CosmicMagnetar/openTriage" target="_blank" rel="noopener noreferrer" className="group p-6 bg-[#050506] border border-white/10 rounded-xl hover:border-[#57ab5a]/50 transition-all">
                            <Github className="w-10 h-10 text-[#6b6b74] group-hover:text-[#ececef] mb-4 transition-colors" />
                            <h3 className="text-lg font-semibold text-[#ececef] mb-2">GitHub Repository</h3>
                            <p className="text-sm text-[#6b6b74] mb-4">Star, report issues, submit PRs.</p>
                            <span className="text-[#5fbf62] text-sm flex items-center gap-1">View Repository <ExternalLink className="w-4 h-4" /></span>
                        </a>
                        <a href="https://github.com/CosmicMagnetar/openTriage#contributing" target="_blank" rel="noopener noreferrer" className="group p-6 bg-[#050506] border border-white/10 rounded-xl hover:border-[#5b9dff]/50 transition-all">
                            <BookOpen className="w-10 h-10 text-[#6b6b74] group-hover:text-[#ececef] mb-4 transition-colors" />
                            <h3 className="text-lg font-semibold text-[#ececef] mb-2">Contribution Guide</h3>
                            <p className="text-sm text-[#6b6b74] mb-4">Learn how to contribute.</p>
                            <span className="text-[#5b9dff] text-sm flex items-center gap-1">Read Guide <ExternalLink className="w-4 h-4" /></span>
                        </a>
                        <a href="https://github.com/CosmicMagnetar/openTriage/issues" target="_blank" rel="noopener noreferrer" className="group p-6 bg-[#050506] border border-white/10 rounded-xl hover:border-[#a77ef0]/50 transition-all">
                            <GitBranch className="w-10 h-10 text-[#6b6b74] group-hover:text-[#ececef] mb-4 transition-colors" />
                            <h3 className="text-lg font-semibold text-[#ececef] mb-2">Good First Issues</h3>
                            <p className="text-sm text-[#6b6b74] mb-4">Beginner-friendly issues.</p>
                            <span className="text-[#a77ef0] text-sm flex items-center gap-1">Browse Issues <ExternalLink className="w-4 h-4" /></span>
                        </a>
                    </div>
                </div>
            </section>

            {/* CTA */}
            <section className="py-24 px-4 bg-[#0f0f12]/30">
                <div className="max-w-4xl mx-auto text-center">
                    <h2 className="text-3xl md:text-4xl font-bold text-[#ececef] mb-4">Find your next contribution</h2>
                    <p className="text-[#8c8c95] mb-8">Sign in with GitHub to see issues that fit you, or the reviews waiting on you.</p>
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                        <button onClick={handleLogin} className="inline-flex items-center gap-2 px-8 py-4 bg-[#57ab5a] text-black rounded-lg font-semibold text-lg hover:bg-[#4a944d] transition-colors">
                            <Github className="w-5 h-5" />
                            Get Started Free
                        </button>
                        <a href="https://github.com/CosmicMagnetar/openTriage" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-8 py-4 border border-white/[0.14] text-[#b9b9c1] hover:text-[#ececef] hover:border-white/20 rounded-lg font-medium transition-colors">
                            <Star className="w-5 h-5" />
                            Star on GitHub
                        </a>
                    </div>
                </div>
            </section>

            {/* Footer - Professional */}
            <footer className="py-16 px-4 border-t border-white/10 bg-[#050506]">
                <div className="max-w-6xl mx-auto">
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-8 mb-12">
                        {/* Brand */}
                        <div className="col-span-2">
                            <div className="flex items-center gap-3 mb-4">
                                <Logo size="sm" />
                                <span className="text-xl font-bold text-[#ececef]">OpenTriage</span>
                            </div>
                            <p className="text-[#8c8c95] text-sm mb-6 max-w-xs leading-relaxed">
                                Find an issue, coordinate a contribution and keep reviews moving.
                            </p>
                            <div className="flex items-center gap-3">
                                <a href="https://github.com/CosmicMagnetar/openTriage" target="_blank" rel="noopener noreferrer" className="w-9 h-9 rounded-lg bg-[#17171b]/80 border border-white/10 flex items-center justify-center text-[#8c8c95] hover:text-[#ececef] hover:bg-[#26262c] transition-all">
                                    <Github className="w-4 h-4" />
                                </a>
                            </div>
                        </div>

                        {/* Product */}
                        <div>
                            <h4 className="text-[#ececef] font-semibold mb-4">Product</h4>
                            <ul className="space-y-3 text-sm">
                                <li><a href="#features" onClick={(e) => scrollToSection(e, 'features')} className="text-[#8c8c95] hover:text-[#ececef] transition-colors">Features</a></li>
                                <li><a href="#how-it-works" onClick={(e) => scrollToSection(e, 'how-it-works')} className="text-[#8c8c95] hover:text-[#ececef] transition-colors">How it Works</a></li>
                                <li><a href="#ai-tech" onClick={(e) => scrollToSection(e, 'ai-tech')} className="text-[#8c8c95] hover:text-[#ececef] transition-colors">Optional AI</a></li>
                            </ul>
                        </div>

                        {/* Resources */}
                        <div>
                            <h4 className="text-[#ececef] font-semibold mb-4">Resources</h4>
                            <ul className="space-y-3 text-sm">
                                <li><a href="https://github.com/CosmicMagnetar/openTriage" target="_blank" rel="noopener noreferrer" className="text-[#8c8c95] hover:text-[#ececef] transition-colors flex items-center gap-1">Documentation <ExternalLink className="w-3 h-3" /></a></li>
                                <li><a href="https://github.com/CosmicMagnetar/openTriage#contributing" target="_blank" rel="noopener noreferrer" className="text-[#8c8c95] hover:text-[#ececef] transition-colors flex items-center gap-1">Contributing <ExternalLink className="w-3 h-3" /></a></li>
                                <li><a href="https://github.com/CosmicMagnetar/openTriage/issues" target="_blank" rel="noopener noreferrer" className="text-[#8c8c95] hover:text-[#ececef] transition-colors flex items-center gap-1">Issues <ExternalLink className="w-3 h-3" /></a></li>
                                <li><a href="https://github.com/CosmicMagnetar/openTriage/releases" target="_blank" rel="noopener noreferrer" className="text-[#8c8c95] hover:text-[#ececef] transition-colors flex items-center gap-1">Changelog <ExternalLink className="w-3 h-3" /></a></li>
                            </ul>
                        </div>

                        {/* Legal */}
                        <div>
                            <h4 className="text-[#ececef] font-semibold mb-4">Legal</h4>
                            <ul className="space-y-3 text-sm">
                                <li><a href="https://github.com/CosmicMagnetar/openTriage/blob/main/LICENSE" target="_blank" rel="noopener noreferrer" className="text-[#8c8c95] hover:text-[#ececef] transition-colors flex items-center gap-1">MIT License <ExternalLink className="w-3 h-3" /></a></li>
                            </ul>
                        </div>
                    </div>

                    {/* Bottom bar */}
                    <div className="pt-8 border-t border-white/[0.06] flex flex-col md:flex-row items-center justify-between gap-4">
                        <div className="flex items-center gap-6 text-sm text-[#6b6b74]">
                            <p>OpenTriage · MIT License</p>
                        </div>
                        <p className="text-sm text-[#6b6b74] flex items-center gap-1">
                            Built with <Heart className="w-3.5 h-3.5 text-[#f0605a] fill-[#f0605a]" /> for the open source community
                        </p>
                    </div>
                </div>
            </footer>

        </div>
    );
};

export default LandingPage;
