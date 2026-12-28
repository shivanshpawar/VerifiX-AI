import { useEffect, useState, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import Brand from "./Brand";

const Navbar = () => {
    const { isAuthenticated, logout, ready, temporary } = useAuth();
    const { pathname } = useLocation();
    const mobileMenuRef = useRef(null);
    const toggleRef = useRef(null);
    const previousPath = useRef(pathname);

    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    const [loggingOut, setLoggingOut] = useState(false);
    const [logoutFailed, setLogoutFailed] = useState(false);
    const isLanding = pathname === "/";
    const isLoggedIn = ready && isAuthenticated;

    useEffect(() => {
        if (previousPath.current === pathname) return;
        previousPath.current = pathname;
        setMobileMenuOpen(false);
    }, [pathname]);

    // Close menu when clicking outside
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (mobileMenuRef.current && !mobileMenuRef.current.contains(event.target)) {
                setMobileMenuOpen(false);
            }
        };

        const closeWithEscape = event => {
            if (event.key === "Escape") {
                setMobileMenuOpen(false);
                toggleRef.current?.focus();
            }
        };
        if (mobileMenuOpen) {
            document.addEventListener("pointerdown", handleClickOutside);
            document.addEventListener("keydown", closeWithEscape);
            return () => {
                document.removeEventListener("pointerdown", handleClickOutside);
                document.removeEventListener("keydown", closeWithEscape);
            };
        }
    }, [mobileMenuOpen]);

    const handleLogout = async () => {
        setMobileMenuOpen(false);
        if (loggingOut) return;
        setLoggingOut(true);
        setLogoutFailed(false);
        try {
            await logout();
        } catch {
            setLogoutFailed(true);
        } finally {
            setLoggingOut(false);
        }
    };

    // Centralized nav config
    const navLinks = [
        { to: "/", label: "Home" },
        ...(isLoggedIn
            ? [
                { to: "/scan", label: "Scan" },
                { to: "/history", label: "History" },
                { to: "/dashboard", label: "Dashboard" },
            ]
            : [{ to: "/scan", label: "Try a scan" }]),
    ];

    const landingLinks = isLanding
        ? [
            { href: "#features", label: "Features" },
            { href: "#how-it-works", label: "How it works" },
            { href: "#cta", label: "Get started" },
        ]
        : [];

    return (
        <nav
            ref={mobileMenuRef}
            role="navigation"
            className="brand-frame fixed top-4 left-1/2 z-50 -translate-x-1/2 rounded-xl glass"
        >
            <div className="brand-content flex items-center justify-between">
                <Brand />

                {/* Desktop Nav */}
                <div className="hidden lg:flex items-center gap-5 xl:gap-8 text-sm text-(--white)/70">
                    {navLinks.map((link) => (
                        <Link
                            key={link.to}
                            to={link.to}
                            className="hover:text-(--white) transition-all"
                        >
                            {link.label}
                        </Link>
                    ))}

                    {landingLinks.map((item) => (
                        <a className="hover:text-(--white) transition-all" key={item.href} href={item.href}>
                            {item.label}
                        </a>
                    ))}
                </div>

                {/* Desktop Auth */}
                <div className="hidden lg:flex items-center gap-2">
                    {isLoggedIn ? (
                        <button className="text-sm glass px-2 py-1 rounded-lg hover:scale-105 transition-all cursor-pointer font-semibold hover:text-(--danger)" disabled={loggingOut} onClick={handleLogout}>Sign out</button>
                    ) : (
                        <>
                            <Link className="text-sm font-semibold px-2 py-1 hover:scale-105 transition-all" to="/signin">Sign in</Link>
                            <Link className="text-sm font-semibold px-2 py-1 rounded-lg bg-linear-to-t from-(--primary)/80 to-(--secondary)/80 hover:scale-105 transition-all" to="/signup">Sign up</Link>
                        </>
                    )}
                </div>

                {/* Mobile Toggle */}
                <button
                    onClick={() => setMobileMenuOpen(open => !open)}
                    className="lg:hidden text-(--white) p-2.5 rounded-lg hover:bg-(--white)/10 transition-all"
                    ref={toggleRef}
                    aria-controls={mobileMenuOpen ? "mobile-menu" : undefined}
                    aria-expanded={mobileMenuOpen}
                    aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
                >
                    {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
                </button>
            </div>

            {/* Mobile Menu */}
            {mobileMenuOpen && (
                <div id="mobile-menu" className="lg:hidden flex flex-col items-center gap-1 px-4 pb-4 max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain *:shrink-0 *:min-h-11 *:flex *:items-center *:justify-center">
                    {navLinks.map((link) => (
                        <Link
                            key={link.to}
                            to={link.to}
                            onClick={() => setMobileMenuOpen(false)}
                            className="w-full"
                        >
                            {link.label}
                        </Link>
                    ))}

                    {landingLinks.map((item) => (
                        <a
                            key={item.href}
                            href={item.href}
                            onClick={() => setMobileMenuOpen(false)}
                            className="w-full"
                        >
                            {item.label}
                        </a>
                    ))}

                    {isLoggedIn ? (
                        <button className="w-full bg-(--danger)/20 border border-(--danger) text-(--danger) px-4 py-2 rounded-lg" disabled={loggingOut} onClick={handleLogout}>Sign out</button>
                    ) : (
                        <>
                            <Link className="text-center w-full sm:w-auto font-semibold rounded-xl px-4 py-2 glass" to="/signin">Sign in</Link>
                            <Link className="mt-2 text-center w-full sm:w-auto font-semibold rounded-xl px-4 py-2 bg-linear-to-t from-(--primary)/80 to-(--secondary)/80 hover:bg-(--primary)" to="/signup">Sign up</Link>
                        </>
                    )}
                </div>
            )}
            {logoutFailed && <p role="alert" className="px-4 pb-2 text-sm text-(--danger)">Couldn’t sign out. Check your connection and try again.</p>}
            {temporary && <p className="text-xs text-(--warning) px-4 pb-2">Temporary session ends on reload.</p>}
        </nav>
    );
};

export default Navbar;
