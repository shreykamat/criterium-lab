import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { Nav } from "@/components/nav";
import { BackLink } from "@/components/back-link";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const session = await getSession();
  if (!session) redirect("/");

  return (
    <>
      <header className="topbar">
        <div className="container">
          <Link href="/dashboard" className="brand">
            <span className="brand-dot" /> Criterium Lab
          </Link>
          <span style={{ flex: 1 }} />
          <div className="user">
            {session.profile && session.profile.startsWith("http") && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={session.profile} alt="" className="avatar" />
            )}
            <span>{session.firstname}</span>
            <form action="/api/auth/logout" method="post">
              <button className="btn btn-ghost" type="submit">Sign out</button>
            </form>
          </div>
        </div>
        <div className="tabbar">
          <div className="container tabbar-inner">
            <Nav />
          </div>
        </div>
      </header>
      <main>
        <div className="container">
          <BackLink />
          {children}
        </div>
      </main>
    </>
  );
}
