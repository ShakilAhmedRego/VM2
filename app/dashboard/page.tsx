"use client"
import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { getSupabase, LeadRow, UserProfileRow, DownloadHistoryRow } from "@/lib/supabase"
import { exportToCSV } from "@/lib/csv"
import { Shield, Download, LogOut, Coins, Search } from "lucide-react"

export default function DashboardPage() {
  const router = useRouter()
  const [profile, setProfile] = useState<UserProfileRow | null>(null)
  const [leads, setLeads] = useState<LeadRow[]>([])
  const [history, setHistory] = useState<DownloadHistoryRow[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [search, setSearch] = useState("")
  const [industryFilter, setIndustryFilter] = useState("all")
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState("")
  const [msgType, setMsgType] = useState<"success" | "error">("success")

  useEffect(() => {
    loadAll()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* ─── data loader ─── */
  const loadAll = async () => {
    const sb = getSupabase()
    const { data: sessionData } = await sb.auth.getSession()
    if (!sessionData?.session) { router.push("/login"); return }
    const uid = sessionData.session.user.id

    /* profile */
    const pRes = await sb.from("user_profiles").select("*").eq("id", uid).single()
    if (pRes.data) {
      const p = pRes.data as UserProfileRow
      if (p.role === "admin") { router.push("/admin"); return }
      setProfile(p)
    }

    /* leads */
    const lRes = await sb.from("leads").select("*").eq("status", "available").order("created_date", { ascending: false })
    if (lRes.data) setLeads(lRes.data as LeadRow[])

    /* download history (just lead_id column) */
    const hRes = await sb.from("download_history").select("lead_id").eq("user_id", uid)
    if (hRes.data) setHistory(hRes.data as DownloadHistoryRow[])

    setLoading(false)
  }

  /* ─── helpers ─── */
  const toast = (text: string, type: "success" | "error") => {
    setMsg(text); setMsgType(type)
    setTimeout(() => setMsg(""), 4000)
  }
  const wasDownloaded = (id: string) => history.some((h) => h.lead_id === id)

  /* ─── derived ─── */
  const industries = ["all", ...new Set(leads.map((l) => l.industry).filter(Boolean) as string[])]
  const filtered = leads.filter((l) => {
    const q = search.toLowerCase()
    const matchQ = !q || (l.company_name || "").toLowerCase().includes(q) || (l.contact_name || "").toLowerCase().includes(q)
    return matchQ && (industryFilter === "all" || l.industry === industryFilter)
  })

  /* ─── selection ─── */
  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  const selectAll = () =>
    setSelected((prev) => (prev.length === filtered.length && filtered.length > 0 ? [] : filtered.map((l) => l.id)))

  /* cost = only NEW downloads */
  const calcCost = () => selected.filter((id) => !wasDownloaded(id)).length

  /* ─── download ─── */
  const handleDownload = async () => {
    if (!selected.length) { toast("Select at least one lead.", "error"); return }
    const cost = calcCost()
    const credits = profile?.credits ?? 0
    if (cost > credits) { toast(`Not enough credits. Need ${cost}, have ${credits}.`, "error"); return }

    const sb = getSupabase()
    const uid = profile!.id

    /* build CSV */
    const rows = leads
      .filter((l) => selected.includes(l.id))
      .map((l) => ({
        "Company Name": l.company_name || "",
        "Contact Name": l.contact_name || "",
        "Email": l.email || "",
        "Phone": l.phone || "",
        "Industry": l.industry || "",
        "Location": l.location || "",
        "Company Size": l.company_size || "",
        "Revenue Range": l.revenue_range || "",
        "Capital Need": l.capital_need || "",
      }))
    exportToCSV(rows, `verifiedmeasure_leads_${new Date().toISOString().split("T")[0]}.csv`)

    /* persist NEW downloads only */
    const newIds = selected.filter((id) => !wasDownloaded(id))
    if (newIds.length) {
      await sb.from("user_profiles").update({ credits: credits - cost }).eq("id", uid)
      await sb.from("download_history").insert(newIds.map((lid) => ({ user_id: uid, lead_id: lid })))
      await sb.from("credit_transactions").insert({
        user_id: uid, amount: -cost, type: "deduct",
        description: `Downloaded ${cost} leads`,
      })
    }

    setSelected([])
    toast(`Downloaded ${rows.length} leads! Cost: ${cost} credits.`, "success")
    loadAll()
  }

  /* ─── loading ─── */
  if (loading)
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" />
      </div>
    )

  /* ─── render ─── */
  return (
    <div className="min-h-screen bg-gray-50">
      {/* toast */}
      {msg && (
        <div className="fixed top-4 right-4 z-50">
          <div className={`${msgType === "success" ? "bg-green-500" : "bg-red-500"} text-white px-5 py-3 rounded-xl shadow-lg font-medium`}>{msg}</div>
        </div>
      )}

      {/* header */}
      <div className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center">
              <Shield className="w-6 h-6 text-blue-600" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">VerifiedMeasure</h1>
              <p className="text-xs text-gray-500">Welcome, {profile?.name}</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 bg-blue-50 px-4 py-2 rounded-xl">
              <Coins className="w-5 h-5 text-yellow-500" />
              <span className="text-xl font-bold text-blue-700">{profile?.credits ?? 0}</span>
              <span className="text-xs text-gray-500">credits</span>
            </div>
            <button onClick={() => { getSupabase().auth.signOut(); router.push("/login") }} className="p-2 text-gray-500 hover:text-gray-700">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {/* body */}
      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* filters */}
        <div className="bg-white rounded-2xl shadow-sm border p-4 mb-6 flex flex-wrap gap-3 items-end">
          <div className="flex-1" style={{ minWidth: 192 }}>
            <label className="block text-xs font-medium text-gray-600 mb-1">Search</label>
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Company or contact…" className="w-full pl-9 pr-4 py-2.5 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>
          <div style={{ width: 192 }}>
            <label className="block text-xs font-medium text-gray-600 mb-1">Industry</label>
            <select value={industryFilter} onChange={(e) => setIndustryFilter(e.target.value)} className="w-full px-3 py-2.5 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
              {industries.map((ind) => <option key={ind} value={ind}>{ind === "all" ? "All Industries" : ind}</option>)}
            </select>
          </div>
        </div>

        {/* toolbar */}
        <div className="bg-white rounded-2xl shadow-sm border p-4 mb-4 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <button onClick={selectAll} className="px-3 py-1.5 bg-gray-100 rounded-lg text-sm font-medium hover:bg-gray-200">
              {selected.length === filtered.length && filtered.length > 0 ? "Deselect All" : "Select All"}
            </button>
            <span className="text-sm text-gray-600">{selected.length} selected</span>
          </div>
          <button onClick={handleDownload} disabled={!selected.length} className={`flex items-center gap-2 px-5 py-2 rounded-xl font-semibold ${selected.length ? "bg-blue-600 text-white hover:bg-blue-700" : "bg-gray-300 text-gray-500 cursor-not-allowed"}`}>
            <Download className="w-4 h-4" />
            Download ({calcCost()} credits)
          </button>
        </div>

        {/* table */}
        <div className="bg-white rounded-2xl shadow-sm border overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Sel</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Company</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Contact</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Industry</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Location</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600 uppercase">Capital Need</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {!filtered.length && <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">No leads found</td></tr>}
                {filtered.map((lead) => {
                  const sel = selected.includes(lead.id)
                  const dl  = wasDownloaded(lead.id)
                  return (
                    <tr key={lead.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3"><input type="checkbox" checked={sel} onChange={() => toggle(lead.id)} className="w-4 h-4 accent-blue-600" /></td>
                      <td className="px-4 py-3"><div className="font-semibold text-gray-900">{lead.company_name}</div><div className="text-xs text-gray-500">{lead.email}</div></td>
                      <td className="px-4 py-3"><div>{lead.contact_name}</div><div className="text-xs text-gray-500">{lead.phone}</div></td>
                      <td className="px-4 py-3"><span className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded-lg text-xs font-medium">{lead.industry}</span></td>
                      <td className="px-4 py-3 text-gray-700">{lead.location}</td>
                      <td className="px-4 py-3"><div className="font-semibold text-green-700">{lead.capital_need}</div>{dl && <span className="text-xs text-green-600 font-medium">FREE re-download</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
        <p className="text-center text-xs text-gray-400 mt-8">Showing {filtered.length} leads · VerifiedMeasure 2026</p>
      </div>
    </div>
  )
}
