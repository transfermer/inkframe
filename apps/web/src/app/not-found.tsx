import { LinkButton } from "@inkframe/ui";
import { SiteHeader } from "@/components/site";
import { t } from "@/i18n/zh-Hant";

// Static (no DB): also used for unmatched URLs and prerendered at build.
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="wrap">
        <section className="nf g12">
          <div className="code mono">404<br />NOT FOUND</div>
          <h1 style={{ whiteSpace: "pre-line" }}>{t.site.notFoundTitle}</h1>
          <p>{t.site.notFoundBody}</p>
          <div className="act"><LinkButton primary href="/">{t.site.backHome}</LinkButton></div>
        </section>
      </main>
      <footer className="site-f"><div className="wrap"><span><span className="dot" />404</span><span>INKFRAME</span></div></footer>
    </>
  );
}
