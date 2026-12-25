import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { dashboardQuery } from "@/api/queries";
import type { Dashboard } from "@/api/types";
import { BarChart, fillDays } from "@/components/BarChart";
import { ActivityList } from "@/components/ActivityList";
import { Empty, Load, PageHead, Panel } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useCan } from "@/stores/session";

function Stat({ label, value, note, to }: { label: string; value: number; note?: string; to?: string }) {
  const body = (
    <>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-[1.7rem] leading-none font-semibold">{formatNumber(value)}</p>
      {note && <p className="mt-2 text-sm text-muted">{note}</p>}
    </>
  );
  return to ? (
    <Link to={to} className="panel block p-4 hover:border-accent">
      {body}
    </Link>
  ) : (
    <div className="panel p-4">{body}</div>
  );
}

function Content({ data }: { data: Dashboard }) {
  const can = useCan();
  const { users, articles, tickets } = data;
  const period = `${data.days} kunda`;
  return (
    <div className="space-y-5">
      {!users && (
        <p role="alert" className="panel border-warn p-4">
          Hisoblar xizmati javob bermayapti, shuning uchun foydalanuvchilar statistikasi ko‘rsatilmadi.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {users && (
          <>
            <Stat label="Foydalanuvchilar" value={users.total} note={`${period} +${formatNumber(users.new)}`} to={can("users.view") ? "/users" : undefined} />
            <Stat label="Bugun faol" value={users.active_today} note={`${period} ${formatNumber(users.active)} faol`} />
          </>
        )}
        <Stat label="Chiqarilgan maqolalar" value={articles.published} note={`${articles.draft} qoralama, ${articles.scheduled} rejada`} to={can("articles.write") ? "/articles" : undefined} />
        <Stat label={`Ko‘rishlar, ${period}`} value={articles.views_period} note={`Jami ${formatNumber(articles.views)}`} />
        <Stat label="Yangi murojaatlar" value={tickets.new} note={`Jami ${formatNumber(tickets.total)}`} to={can("tickets.view") ? "/tickets?status=new" : undefined} />
        <Stat label="Javob kutmoqda" value={tickets.pending} />
        <Stat label="Javob berilgan" value={tickets.answered} />
        {users && <Stat label="Bloklangan" value={users.blocked} to={can("users.view") ? "/users?status=blocked" : undefined} />}
      </div>
      <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <BarChart title="Maqola ko‘rishlari" data={fillDays(data.views_per_day, data.days)} />
        {users && <BarChart title="Ro‘yxatdan o‘tganlar" data={fillDays(users.registrations, data.days)} />}
        <BarChart title="Murojaatlar" data={fillDays(data.tickets_per_day, data.days)} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title={`Ommabop maqolalar, ${period}`}>
          {data.popular.length === 0 ? (
            <Empty>Bu davrda ko‘rishlar bo‘lmagan.</Empty>
          ) : (
            <ol className="space-y-2.5">
              {data.popular.map((article) => (
                <li key={article.id} className="flex justify-between gap-4">
                  {can("articles.write") ? (
                    <Link to={`/articles/${article.id}`} className="min-w-0 truncate hover:text-accent">
                      {article.title}
                    </Link>
                  ) : (
                    <span className="min-w-0 truncate">{article.title}</span>
                  )}
                  <span className="text-muted tabular-nums">{formatNumber(article.views)}</span>
                </li>
              ))}
            </ol>
          )}
        </Panel>
        {can("logs.view") && (
          <Panel
            title="So‘nggi harakatlar"
            action={
              <Link to="/logs" className="text-link text-sm">
                Hammasi
              </Link>
            }
          >
            <ActivityList items={data.recent_activity} />
          </Panel>
        )}
      </div>
    </div>
  );
}

export function Overview() {
  const [days, setDays] = useState(30);
  const query = useQuery(dashboardQuery(days));
  return (
    <>
      <PageHead title="Umumiy ko‘rinish">
        <div role="group" aria-label="Davr" className="flex gap-1">
          {[7, 30, 90].map((value) => (
            <button key={value} aria-pressed={days === value} className="button-quiet aria-pressed:border-accent aria-pressed:bg-tint" onClick={() => setDays(value)}>
              {value} kun
            </button>
          ))}
        </div>
      </PageHead>
      <Load query={query}>{(data) => <Content data={data} />}</Load>
    </>
  );
}
