"use client"
import { useState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import { getSupabase, LeadRow, UserProfileRow } from "@/lib/supabase"
import { Shield, Upload, Users, Database, LogOut, Coins } from "lucide-react"

export default function AdminPage() {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [leads, setLeads] = useState<LeadRow[]>([])
  const [users, setUsers] = useState<UserProfileRow[]>([])
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState("")
  const [msgType, setMsgType] = useState<"success" | "error">("success")
  const [grantUserId, setGrantUserId] = useState("")
  const [grantAmount, setGrantAmount] = useState("")

  useEffect(() => {
    guardAndLoad()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* ─── admin guard ─── */
  const guardAndLoad = async () => {
    const sb = getSupabase()

    /* 1 – must have a live session */
    const { data: sessionData } = await sb.auth.getSession()
    if (!sessionData?.session) { router.push("/login"); return }
    const uid = sessionData.session.user.id

    /* 2 – fetch role, cast explicitly so TS knows the shape */
    const pRes = await sb.from("user_profiles").select("role").eq("id", uid).single()
    const profile = pRes.data as { role: string } | null   // ← the cast that kills the "never" error

    if (!profile || profile.role !== "admin") { router.push("/dashboard"); return }

    /* 3 – all clear, load data */
    await fetchData()
    setLoading(false)
  }

  /* ─── fetch tables ─── */
  const fetchData = async () => {
    const sb = getSupabase()
    const lRes = await sb.from("leads").select("*").order("created_date", { ascending: false })
    if (lRes.data) setLeads(lRes.data as LeadRow[])

    const uRes = await sb.from("user_profiles").select("*").order("created_at", { ascending: false })
    if (uRes.data) setUsers(uRes.data as UserProfileRow[])
  }

  /* ─── toast ─── */
  const toast = (text: string, type: "success" | "error") => {
    setMsg(text); setMsgType(type)
    setTimeout(() => setMsg(""), 4000)
  }

  /* ─── CSV upload ─── */
  const handleCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = async (ev) => {
      try {
        const text = ev.target?.result ? String(ev.target.result) : ""
        const lines = text.split("\n")
        if (lines.length < 2) { toast("CSV needs a header + at least one row.", "error"); return }

        const headers = lines[0].split(",").map((h) => h.trim().replace(/"/g, "").toLowerCase())
        const col = (row: string[], name: string) => {
          const i = headers.indexOf(name)
          return i === -1 ? "" : (row[i] || "").trim().replace(/"/g, "")
        }

        const rows: Record<string, string>[] = []
        for (let i = 1; i < lines.length; i++) {
          if (!lines[i].trim()) continue
          const c = lines[i].split(",")
          rows.push({
            lead_id: "LEAD-" + Date.now() + "-" + i,
            company_name: col(c, "company_name") || col(c, "company") || "Unknown",
            contact_name: col(c, "contact_name") || col(c, "contact") || "",
            email: col(c, "email") || "",
            phone: col(c, "phone") || "",
            industry: col(c, "industry") || "",
            location: col(c, "location") || "",
            company_size: col(c, "company_size") || col(c, "company size") || "",
            revenue_range: col(c, "revenue_range") || col(c, "revenue") || "",
            capital_need: col(c, "capital_need") || col(c, "capital need") || "",
            status: "available",
          })
        }
        if (!rows.length) { toast("No valid rows in CSV.", "error"); return }

        const res = await getSupabase().from("leads").insert(rows)
        if (res.error) { toast("Insert error: " + res.error.message, "error"); return }

        await fetchData()
        toast(`Imported ${rows.length} leads!`, "success")
      } catch {
        toast("CSV parse error – check format.", "error")
      }
    }
    reader.readAsText(file)
    if (e.target) e.target.value = ""   // reset so same file can re-upload
  }

  /* ─── grant credits ─── */
  const handleGrant = async () => {
    if (!grantUserId || !grantAmount) return
    const amount = parseInt(grantAmount, 10)
    if (isNaN(amount) || amount <= 0) { toast("Enter a valid positive number.", "error"); return }

    const sb = getSupabase()
    const user = users.find((u) => u.id === grantUserId)
    const newBal = (user?.credits ?? 0) + amount

    await sb.from("user_profiles").update({ credits: newBal }).eq("id", grantUserId)
    await sb.from("credit_transactions").insert({
      user_id: grantUserId, amount, type: "grant",
      description: `Admin granted ${amount} credits`,
    })

    setGrantUserId("")
    setGrantAmount("")
    await fetchData()
    toast(`Granted ${amount} credits to ${user?.name ?? "user"}!`, "success")
  }

  /* ─── loading ─── */
  if (loading)
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-purple-600" />
      </div>
    )

  /* ─── derived ─── */
  const clientUsers = users.filter((u) => u.role === "client")
  const totalCredits = users.reduce((s, u) => s + (u.credits || 0), 0)

  /* ─── render ─── */
  return (
    <div className="min-h-screen bg-gray-50">
      {/* toast */}
      {msg && (
        <div className="fixed top-4 right-4 z-50">
          <div className={`${msgType === "success" ? "bg-green-500" : "bg-red-500"} text-white px-5 py-3 rounded-xl shadow-lg font-medium`}>{msg}</div>
        </div>
      )}

      {/* purple header */}
      <div className="bg-gradient-to-r from-purple-600 to-blue-600 text-white">
        <div className="max-w-7xl mx-auto px-4 py-5 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-white bg-opacity-20 rounded-xl flex items-center justify-center">
              <Shield className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Admin Panel</h1>
              <p className="text-purple-200 text-sm">VerifiedMeasure Management</p>
            </div>
          </div>
          <button onClick={() => { getSupabase().auth.signOut(); router.push("/login") }} className="flex items-center gap-2 bg-white bg-opacity-20 hover:bg-opacity-30 px-4 py-2 rounded-xl">
            <LogOut className="w-4 h-4" /> Logout
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* stat cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          {[
            { label: "Total Leads", value: leads.length, icon: <Database className="w-6 h-6 text-purple-600" />, bg: "bg-purple-100" },
            { label: "Active Clients", value: clientUsers.length, icon: <Users className="w-6 h-6 text-blue-600" />, bg: "bg-blue-100" },
            { label: "Total Credits", value: totalCredits, icon: <Coins className="w-6 h-6 text-yellow-600" />, bg: "bg-yellow-100" },
          ].map((s) => (
            <div key={s.label} className="bg-white rounded-2xl shadow-sm border p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-gray-500 text-sm">{s.label}</p>
                  <p className="text-3xl font-bold text-gray-900">{s.value}</p>
                </div>
                <div className={`w-12 h-12 ${s.bg} rounded-xl flex items-center justify-center`}>{s.icon}</div>
              </div>
            </div>
          ))}
        </div>

        {/* leads section */}
        <div className="bg-white rounded-2xl shadow-sm border p-6 mb-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-bold text-gray-900">Leads</h2>
            <div>
              <input type="file" ref={fileRef} onChange={handleCSV} accept=".csv" className="hidden" />
              <button onClick={() => fileRef.current?.click()} className="bg-green-600 text-white px-5 py-2 rounded-xl font-semibold flex items-center gap-2 hover:bg-green-700">
                <Upload className="w-4 h-4" /> Upload CSV
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase">Company</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase">Contact</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase">Industry</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase">Location</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase">Capital Need</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {!leads.length && <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-500">No leads. Upload a CSV.</td></tr>}
                {leads.slice(0, 20).map((lead) => (
                  <tr key={lead.id} className="hover:bg-gray-50">
                    <td className="px-4 py-2"><div className="font-medium">{lead.company_name}</div><div className="text-xs text-gray-500">{lead.email}</div></td>
                    <td className="px-4 py-2">{lead.contact_name}</td>
                    <td className="px-4 py-2"><span className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded-lg text-xs">{lead.industry}</span></td>
                    <td className="px-4 py-2 text-gray-600">{lead.location}</td>
                    <td className="px-4 py-2 font-semibold text-green-700">{lead.capital_need}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* users & credits section */}
        <div className="bg-white rounded-2xl shadow-sm border p-6">
          <h2 className="text-lg font-bold text-gray-900 mb-4">Users & Credits</h2>

          {/* grant bar */}
          <div className="bg-gray-50 rounded-xl p-4 mb-4 flex flex-wrap gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Select User</label>
              <select value={grantUserId} onChange={(e) => setGrantUserId(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500" style={{ minWidth: 220 }}>
                <option value="">-- Pick a user --</option>
                {clientUsers.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Credits</label>
              <input type="number" value={grantAmount} onChange={(e) => setGrantAmount(e.target.value)} placeholder="100" className="px-3 py-2 border border-gray-300 rounded-xl text-sm w-28 focus:outline-none focus:ring-2 focus:ring-purple-500" />
            </div>
            <button onClick={handleGrant} disabled={!grantUserId || !grantAmount} className={`px-5 py-2 rounded-xl font-semibold ${grantUserId && grantAmount ? "bg-purple-600 text-white hover:bg-purple-700" : "bg-gray-300 text-gray-500 cursor-not-allowed"}`}>
              Grant Credits
            </button>
          </div>

          {/* users table */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase">Name</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase">Email</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase">Company</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase">Credits</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-600 uppercase">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {!users.length && <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-500">No users yet.</td></tr>}
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-gray-50">
                    <td className="px-4 py-2 font-medium">{u.name}</td>
                    <td className="px-4 py-2 text-gray-600">{u.email}</td>
                    <td className="px-4 py-2 text-gray-600">{u.company}</td>
                    <td className="px-4 py-2"><span className="font-bold text-blue-600">{u.credits}</span></td>
                    <td className="px-4 py-2">
                      <span className={`px-2 py-0.5 rounded-lg text-xs font-semibold ${u.role === "admin" ? "bg-purple-100 text-purple-800" : "bg-gray-100 text-gray-700"}`}>{u.role}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
