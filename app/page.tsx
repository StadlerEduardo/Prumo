import Simulator from "./components/Simulator";
import Forecast from "./components/Forecast";

export default function Home() {
  return (
    <>
      <header className="mx-auto flex w-[min(1120px,100%-2.5rem)] items-center justify-between py-5">
        <a href="#" className="font-display text-2xl font-extrabold tracking-tight">Prumo</a>
        <nav aria-label="Principal" className="hidden gap-7 text-muted md:flex">
          <a className="hover:text-ink" href="#recursos">Recursos</a>
          <a className="hover:text-ink" href="#comecar">Preços</a>
          <a className="hover:text-ink" href="#contato">Contato</a>
        </nav>
        <a href="#comecar" className="rounded-lg border border-line bg-surface px-4 py-2 font-semibold hover:opacity-80">Entrar</a>
      </header>

      <main>
        <section className="mx-auto grid w-[min(1120px,100%-2.5rem)] items-start gap-12 py-10 lg:grid-cols-2 lg:py-16">
          <div className="lg:pt-6">
            <h1 className="max-w-[14ch] font-display text-5xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">Saiba quanto pode gastar hoje, sem abrir uma planilha.</h1>
            <p className="mt-6 max-w-[46ch] text-xl text-muted">O Prumo reúne seus ganhos e gastos, projeta o saldo dos próximos meses e mostra o que cabe no seu bolso hoje.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#comecar" className="rounded-lg bg-brand px-5 py-3 font-semibold text-on-brand hover:opacity-90">Começar grátis</a>
              <a href="#recursos" className="rounded-lg border border-line bg-surface px-5 py-3 font-semibold hover:opacity-80">Ver recursos</a>
            </div>
            <p className="mt-4 text-sm text-muted">Teste ao lado: lance uma entrada ou saída e acompanhe a chamada ao servidor.</p>
          </div>
          <Simulator />
        </section>

        <section id="previsao" className="mx-auto w-[min(1120px,100%-2.5rem)] py-16">
          <h2 className="max-w-[22ch] font-display text-4xl font-bold tracking-tight">Veja o saldo de amanhã antes de decidir hoje.</h2>
          <div className="mt-10"><Forecast /></div>
        </section>

        <section id="recursos" className="mx-auto w-[min(1120px,100%-2.5rem)] py-16">
          <h2 className="max-w-[20ch] font-display text-4xl font-bold tracking-tight">O que o Prumo resolve no dia a dia</h2>
          <div className="mt-10 grid gap-10 md:grid-cols-3">
            <article className="border-t-2 border-brand pt-4">
              <h3 className="font-display text-2xl font-bold">Categorias que se organizam</h3>
              <p className="mt-2 text-muted">Cada lançamento cai na categoria certa e o resumo do mês fica pronto sem retrabalho.</p>
            </article>
            <article className="border-t-2 border-brand pt-4">
              <h3 className="font-display text-2xl font-bold">Fluxo de caixa de 90 dias</h3>
              <p className="mt-2 text-muted">Veja com antecedência se o saldo cobre as contas que vencem nas próximas semanas.</p>
            </article>
            <article className="border-t-2 border-brand pt-4">
              <h3 className="font-display text-2xl font-bold">Contas fixas sob controle</h3>
              <p className="mt-2 text-muted">Veja quanto da sua renda já nasce comprometida com aluguel, assinaturas e parcelas.</p>
            </article>
          </div>
        </section>

        <section id="comecar" className="mx-auto flex w-[min(1120px,100%-2.5rem)] flex-wrap items-center justify-between gap-6 border-t border-line py-16">
          <h2 className="max-w-[20ch] font-display text-4xl font-bold tracking-tight">Organize o seu mês em 10 minutos.</h2>
          <a href="#" className="rounded-lg bg-brand px-5 py-3 font-semibold text-on-brand hover:opacity-90">Criar conta grátis</a>
        </section>
      </main>

      <footer id="contato" className="mx-auto flex w-[min(1120px,100%-2.5rem)] flex-wrap justify-between gap-4 border-t border-line pb-12 pt-8 text-sm text-muted">
        <span>© 2026 Prumo Finanças</span>
        <nav aria-label="Rodapé" className="flex gap-6"><a href="#">Privacidade</a><a href="#">Termos</a><a href="#">ola@prumo.example</a></nav>
      </footer>
    </>
  );
}
