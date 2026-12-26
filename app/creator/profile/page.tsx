"use client"
import { useCallback, useEffect, useState } from "react"
import Cropper, { type Area } from "react-easy-crop"
import { Camera, MapPin } from "lucide-react"
import { TopBar } from "@/components/layout/top-bar"
import { toast } from "@/components/ui/toast"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ApiError, meContext } from "@/lib/api/client"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { SOCIAL_RETURN_KEY, startConnect } from "@/lib/api/social-accounts"
import {
  CREATOR_FORMATS,
  CREATOR_GENDERS,
  CREATOR_NICHES,
  MAX_INTERESTS,
  formatCpf,
  loadCreatorLegalData,
  loadCreatorMetrics,
  loadCreatorProfile,
  metricTiles,
  profileMissing,
  recordPersonal,
  saveCreatorLegalData,
  saveCreatorProfile,
  toLegalDataInput,
  toProfileForm,
  toProfileInput,
  toggleInterest,
  uploadCreatorPhoto,
  type CreatorAddress,
  type CreatorLegalData,
  type CreatorMetrics,
  type CreatorProfile,
  type MetricKey,
  type ProfileForm,
} from "@/lib/api/creator-profile"
import type { CepPlace } from "@/lib/geo/cep"
import { useCep } from "@/lib/geo/use-cep"
import { useI18n } from "@/lib/i18n"
import { useAuthStore } from "@/lib/stores/auth"

const NICHE_LABEL: Record<string, string> = {
  beauty: "Beleza", education: "Educação", entertainment: "Entretenimento", fashion: "Moda", finance: "Finanças",
  fitness: "Fitness", food: "Gastronomia", gaming: "Games", health: "Saúde", home_decor: "Casa e decoração",
  lifestyle: "Estilo de vida", music: "Música", parenting: "Maternidade e paternidade", pets: "Pets",
  sports: "Esportes", tech: "Tecnologia", travel: "Viagem", other: "Outro",
}
const FORMAT_LABEL: Record<string, string> = {
  short_video: "Vídeo curto", long_video: "Vídeo longo", photo: "Foto", stories: "Stories", live: "Live", text: "Texto",
}
const GENDER_LABEL: Record<string, string> = {
  female: "Feminino", male: "Masculino", non_binary: "Não binário", other: "Outro", prefer_not_to_say: "Prefiro não informar",
}
const METRIC_LABEL: Record<MetricKey, string> = {
  followers: "Seguidores", reach: "Alcance", accountsEngaged: "Contas engajadas", interactions: "Interações", views: "Visualizações",
}
const PROFILE_ERRORS: Record<string, string> = {
  creator_name_required: "Informe o nome de creator.",
  main_niche_required: "Escolha o nicho principal.",
  too_many_interests: `Escolha até ${MAX_INTERESTS} interesses.`,
  invalid_media_kit_url: "O link do mídia kit deve começar com http:// ou https://.",
  creator_registration_incomplete: "Conclua seu cadastro antes de salvar o perfil.",
  creator_profile_required: "Salve o perfil antes de enviar a foto.",
  unsupported_image_type: "Envie uma foto PNG ou JPEG.",
  photo_too_large: "A foto deve ter até 5 MB.",
  address_incomplete: "Preencha todos os campos do endereço.",
  invalid_cnpj: "CNPJ inválido.",
  invalid_phone: "Telefone inválido. Use DDD e número.",
  phone_required: "Informe o telefone.",
  instagram_reconnect_required: "Reconecte seu Instagram para ver as métricas.",
  instagram_unavailable: "O Instagram não respondeu. Tente de novo em instantes.",
}

const fmt = (n: number) => n.toLocaleString("pt-BR")
const selectClass = "h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm"
const EMPTY_ADDRESS: CreatorAddress = { postalCode: "", street: "", number: "", complement: "", district: "", city: "", state: "", country: "BR" }

async function cropSquare(src: string, area: Area) {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error("Falha ao carregar a imagem"))
    img.src = src
  })
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 512
  canvas.getContext("2d")?.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, 512, 512)
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Falha ao gerar a imagem"))), "image/jpeg", 0.9)
  )
}

// The Creator's own profile: editable profile, own Instagram metrics and the
// registration data (address, phone, CNPJ; CPF read only). Metrics read with
// the Creator's token stay on this screen, never on a Brand one (Meta 5.b.ii).
export default function CreatorProfilePage() {
  const { t } = useI18n()
  const { signedIn, getToken } = useApi()
  const registration = useAuthStore((s) => s.creatorRegistration)
  const [profile, setProfile] = useState<CreatorProfile | null>(null)
  const [form, setForm] = useState<ProfileForm>(() => toProfileForm(null, null))
  const [legal, setLegal] = useState<CreatorLegalData | null>(null)
  const [address, setAddress] = useState<CreatorAddress>(EMPTY_ADDRESS)
  const [cnpj, setCnpj] = useState("")
  const [phone, setPhone] = useState(registration?.phone ?? "")
  const [metrics, setMetrics] = useState<CreatorMetrics | null>(null)
  const [metricsError, setMetricsError] = useState<unknown>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [invalid, setInvalid] = useState<string[]>([])
  const [saving, setSaving] = useState<"profile" | "registration" | "photo" | null>(null)
  const [photoSource, setPhotoSource] = useState<string | null>(null)
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [area, setArea] = useState<Area | null>(null)
  const [connecting, setConnecting] = useState(false)

  const fillAddress = useCallback(
    (update: <A extends CepPlace>(address: A) => A) => setAddress((current) => update(current)),
    []
  )
  const cep = useCep(fillAddress)

  const errorText = useCallback((err: unknown) => {
    const code = err instanceof ApiError ? err.code : ""
    return PROFILE_ERRORS[code] ?? apiErrorMessage(t, err)
  }, [t])

  useEffect(() => {
    if (!signedIn) return
    let cancelled = false
    ;(async () => {
      const ctx = await meContext(getToken)
      const [loadedProfile, loadedLegal] = await Promise.all([loadCreatorProfile(ctx), loadCreatorLegalData(ctx)])
      if (cancelled) return
      setProfile(loadedProfile)
      setLegal(loadedLegal)
      setForm(toProfileForm(loadedProfile, loadedLegal?.address ?? null))
      setAddress({ ...EMPTY_ADDRESS, ...loadedLegal?.address, complement: loadedLegal?.address?.complement ?? "" })
      setCnpj(loadedLegal?.cnpj ?? "")
      const loadedMetrics = await loadCreatorMetrics(ctx).catch((err: unknown) => {
        if (!cancelled) setMetricsError(err)
        return null
      })
      if (!cancelled) setMetrics(loadedMetrics)
    })().catch((err: unknown) => {
      if (!cancelled) setLoadError(err)
    })
    return () => {
      cancelled = true
    }
  }, [signedIn, getToken])

  const set = <K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) => setForm((f) => ({ ...f, [key]: value }))
  const fail = (err: unknown) => toast.add({ type: "error", title: "Não foi possível salvar", description: errorText(err) })

  const saveProfile = async () => {
    const missing = profileMissing(form)
    setInvalid(missing)
    if (missing.length > 0) return
    setSaving("profile")
    try {
      setProfile(await saveCreatorProfile(await meContext(getToken), toProfileInput(form)))
      toast.add({ type: "success", title: "Perfil salvo" })
    } catch (err) {
      fail(err)
    } finally {
      setSaving(null)
    }
  }

  const saveRegistration = async () => {
    if (!legal) return
    setSaving("registration")
    try {
      const ctx = await meContext(getToken)
      await saveCreatorLegalData(ctx, toLegalDataInput(legal, address, cnpj))
      if (registration?.fullName && phone.trim() !== (registration.phone ?? "")) {
        const updated = await recordPersonal(ctx, { fullName: registration.fullName, phone: phone.trim(), whatsapp: registration.whatsapp })
        useAuthStore.setState({ creatorRegistration: updated })
      }
      toast.add({ type: "success", title: "Dados cadastrais salvos" })
    } catch (err) {
      fail(err)
    } finally {
      setSaving(null)
    }
  }

  // Real OAuth on social-listening; the return page brings the Creator back here.
  const connectInstagram = async () => {
    setConnecting(true)
    try {
      const url = await startConnect(await meContext(getToken), "instagram")
      window.sessionStorage.setItem(SOCIAL_RETURN_KEY, "/creator/profile")
      window.location.assign(url)
    } catch (err) {
      setConnecting(false)
      toast.add({ type: "error", title: "Não foi possível conectar o Instagram", description: errorText(err) })
    }
  }

  const pickPhoto = (file: File | undefined) => {
    if (!file) return
    setZoom(1)
    setCrop({ x: 0, y: 0 })
    setPhotoSource(URL.createObjectURL(file))
  }

  const closePhoto = () => {
    if (photoSource) URL.revokeObjectURL(photoSource)
    setPhotoSource(null)
  }

  const uploadPhoto = async () => {
    if (!photoSource || !area) return
    setSaving("photo")
    try {
      const blob = await cropSquare(photoSource, area)
      setProfile(await uploadCreatorPhoto(await meContext(getToken), blob))
      closePhoto()
      toast.add({ type: "success", title: "Foto atualizada" })
    } catch (err) {
      fail(err)
    } finally {
      setSaving(null)
    }
  }

  if (!signedIn || loadError) {
    return (
      <div className="flex flex-col flex-1">
        <TopBar title={t("pages.myProfile")} />
        <p className="p-6 text-sm text-zinc-500">
          {loadError ? errorText(loadError) : "Entre com sua conta de creator para editar o perfil."}
        </p>
      </div>
    )
  }

  const location = [form.city, form.state, form.country].filter(Boolean).join(", ")

  return (
    <div className="flex flex-col flex-1">
      <TopBar title={t("pages.myProfile")} subtitle={t("pages.howBrandsSeeYou")} />

      <div className="p-6 max-w-4xl mx-auto w-full space-y-4">
        <Card className="p-6">
          <div className="flex items-start gap-5">
            <label className={`relative h-16 w-16 shrink-0 ${profile?.valid ? "cursor-pointer" : "opacity-60"}`} title={profile?.valid ? "Trocar foto" : "Salve o perfil para enviar uma foto"}>
              {profile?.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={profile.photoUrl} alt="" className="h-16 w-16 rounded-full object-cover" />
              ) : (
                <div className="h-16 w-16 rounded-full bg-zinc-900 flex items-center justify-center text-white text-xl font-bold">
                  {(form.creatorName || "?").charAt(0).toUpperCase()}
                </div>
              )}
              <Camera size={14} className="absolute bottom-0 right-0 rounded-full bg-white p-0.5 text-zinc-700" />
              <input type="file" accept="image/png,image/jpeg" className="sr-only" disabled={!profile?.valid}
                onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = "" }} />
            </label>
            <div className="flex-1">
              <h2 className="text-lg font-semibold text-zinc-900">{profile?.creatorName || "Seu perfil de creator"}</h2>
              {location && (
                <div className="flex items-center gap-1 text-xs text-zinc-500 mt-1"><MapPin size={11} />{location}</div>
              )}
              {profile?.bio && <p className="text-sm text-zinc-600 mt-2">{profile.bio}</p>}
              <div className="flex flex-wrap gap-1.5 mt-3">
                {profile?.mainNiche && <Badge>{NICHE_LABEL[profile.mainNiche]}</Badge>}
                {profile?.interests.map((n) => <Badge key={n} variant="outline">{NICHE_LABEL[n]}</Badge>)}
              </div>
            </div>
          </div>
        </Card>

        <Tabs defaultValue="profile">
          <TabsList>
            <TabsTrigger value="profile">Perfil</TabsTrigger>
            <TabsTrigger value="metrics">Métricas</TabsTrigger>
            <TabsTrigger value="registration">Dados cadastrais</TabsTrigger>
          </TabsList>

          <TabsContent value="profile" className="mt-4">
            <Card className="p-5 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="creatorName">Nome de creator *</Label>
                  <Input id="creatorName" maxLength={100} value={form.creatorName} aria-invalid={invalid.includes("creatorName")}
                    onChange={(e) => set("creatorName", e.target.value)} />
                  {invalid.includes("creatorName") && <p className="text-xs text-red-600">{PROFILE_ERRORS.creator_name_required}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="mainNiche">Nicho principal *</Label>
                  <select id="mainNiche" className={selectClass} value={form.mainNiche} aria-invalid={invalid.includes("mainNiche")}
                    onChange={(e) => set("mainNiche", e.target.value as ProfileForm["mainNiche"])}>
                    <option value="">Selecione</option>
                    {CREATOR_NICHES.map((n) => <option key={n} value={n}>{NICHE_LABEL[n]}</option>)}
                  </select>
                  {invalid.includes("mainNiche") && <p className="text-xs text-red-600">{PROFILE_ERRORS.main_niche_required}</p>}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Interesses (até {MAX_INTERESTS})</Label>
                <div className="flex flex-wrap gap-1.5">
                  {CREATOR_NICHES.map((n) => {
                    const on = form.interests.includes(n)
                    return (
                      <Button key={n} type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on}
                        disabled={!on && form.interests.length >= MAX_INTERESTS}
                        onClick={() => set("interests", toggleInterest(form.interests, n))}>
                        {NICHE_LABEL[n]}
                      </Button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bio">Apresentação</Label>
                <Textarea id="bio" maxLength={300} value={form.bio} onChange={(e) => set("bio", e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <Label>Formatos que produz</Label>
                <div className="flex flex-wrap gap-4">
                  {CREATOR_FORMATS.map((f) => (
                    <label key={f} className="flex items-center gap-2 text-sm">
                      <Checkbox checked={form.formats.includes(f)}
                        onCheckedChange={(on) => set("formats", on ? [...form.formats, f] : form.formats.filter((x) => x !== f))} />
                      {FORMAT_LABEL[f]}
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="mediaKit">Link do mídia kit</Label>
                  <Input id="mediaKit" type="url" placeholder="https://" value={form.mediaKitUrl} onChange={(e) => set("mediaKitUrl", e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="gender">Gênero</Label>
                  <select id="gender" className={selectClass} value={form.gender}
                    onChange={(e) => set("gender", e.target.value as ProfileForm["gender"])}>
                    <option value="">Não informado</option>
                    {CREATOR_GENDERS.map((g) => <option key={g} value={g}>{GENDER_LABEL[g]}</option>)}
                  </select>
                </div>
                {(["city", "state", "country"] as const).map((key) => (
                  <div key={key} className="space-y-1.5">
                    <Label htmlFor={key}>{{ city: "Cidade", state: "Estado", country: "País" }[key]}</Label>
                    <Input id={key} maxLength={100} value={form[key]} onChange={(e) => set(key, e.target.value)} />
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <Button onClick={saveProfile} disabled={saving !== null}>{saving === "profile" ? "Salvando…" : "Salvar perfil"}</Button>
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="metrics" className="mt-4 space-y-4">
            {metrics ? (
              <>
                <p className="text-xs text-zinc-500">
                  Instagram @{metrics.instagram.username} · últimos {metrics.instagram.windowDays} dias. Só você vê estes números.
                </p>
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  {metricTiles(metrics).map((m) => (
                    <Card key={m.key} className="p-4 text-center">
                      <p className="text-xl font-semibold text-zinc-900">{m.estimated ? "~" : ""}{fmt(m.value)}</p>
                      <p className="text-xs text-zinc-400 mt-0.5">{METRIC_LABEL[m.key]}</p>
                      {m.estimated && <Badge variant="outline" className="mt-1 text-[10px]">Estimativa</Badge>}
                    </Card>
                  ))}
                </div>
                <div className="grid lg:grid-cols-2 gap-4">
                  {([["byAge", "Faixa etária"], ["byGender", "Gênero"], ["byCountry", "Países"], ["byCity", "Cidades"]] as const).map(([key, title]) => (
                    <Card key={key} className="p-4">
                      <h3 className="text-sm font-semibold text-zinc-800 mb-3">{title}</h3>
                      {metrics.instagram.audience[key].length === 0 ? (
                        <p className="text-xs text-zinc-400">Indisponível para contas com menos de 100 seguidores.</p>
                      ) : (
                        metrics.instagram.audience[key].map((s) => (
                          <div key={s.key} className="flex justify-between text-xs mb-1.5">
                            <span className="text-zinc-500">{s.key}</span>
                            <span className="text-zinc-800">{fmt(s.accounts)}</span>
                          </div>
                        ))
                      )}
                    </Card>
                  ))}
                </div>
              </>
            ) : (
              <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-zinc-500">
                  {metricsError ? errorText(metricsError) : "Conecte seu Instagram para ver suas métricas."}
                </p>
                {(!metricsError || (metricsError instanceof ApiError && metricsError.code === "instagram_reconnect_required")) && (
                  <Button size="sm" disabled={connecting} onClick={connectInstagram}>
                    {connecting ? "Abrindo…" : "Conectar Instagram"}
                  </Button>
                )}
              </Card>
            )}
          </TabsContent>

          <TabsContent value="registration" className="mt-4">
            <Card className="p-5 space-y-4">
              {!legal ? (
                <p className="text-sm text-zinc-500">Conclua seu cadastro para editar estes dados.</p>
              ) : (
                <>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="cpf">CPF</Label>
                      <Input id="cpf" value={formatCpf(legal.cpf)} readOnly disabled />
                      <p className="text-xs text-zinc-400">Para corrigir o CPF, fale com o suporte.</p>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="phone">Telefone</Label>
                      <Input id="phone" type="tel" value={phone} disabled={!registration?.fullName} onChange={(e) => setPhone(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cnpj">CNPJ</Label>
                      <Input id="cnpj" placeholder="Deixe em branco se não tiver" value={cnpj} onChange={(e) => setCnpj(e.target.value)} />
                    </div>
                  </div>
                  <h3 className="text-sm font-semibold text-zinc-900">Endereço</h3>
                  <div className="grid sm:grid-cols-3 gap-4">
                    {([["postalCode", "CEP"], ["street", "Rua"], ["number", "Número"], ["complement", "Complemento"], ["district", "Bairro"], ["city", "Cidade"], ["state", "UF"], ["country", "País"]] as const).map(([key, label]) => (
                      <div key={key} className="space-y-1.5">
                        <Label htmlFor={`address-${key}`}>{label}</Label>
                        <Input id={`address-${key}`} value={address[key] ?? ""} onChange={(e) => {
                          setAddress((a) => ({ ...a, [key]: e.target.value }))
                          if (key === "postalCode" && address.country.trim().toUpperCase() === "BR") void cep.search(e.target.value)
                        }} />
                        {key === "postalCode" && cep.message && (
                          <p role="status" className="text-xs text-zinc-500">{t(cep.message)}</p>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-end">
                    <Button onClick={saveRegistration} disabled={saving !== null}>{saving === "registration" ? "Salvando…" : "Salvar dados"}</Button>
                  </div>
                </>
              )}
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={photoSource !== null} onOpenChange={(open) => !open && saving !== "photo" && closePhoto()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Ajustar foto</DialogTitle></DialogHeader>
          <div className="relative aspect-square overflow-hidden rounded-2xl bg-zinc-950">
            {photoSource && (
              <Cropper image={photoSource} crop={crop} zoom={zoom} aspect={1} cropShape="round"
                onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={(_, pixels) => setArea(pixels)} />
            )}
          </div>
          <input type="range" min={1} max={3} step={0.01} value={zoom} aria-label="Zoom" onChange={(e) => setZoom(Number(e.target.value))} />
          <DialogFooter>
            <Button variant="outline" onClick={closePhoto} disabled={saving === "photo"}>Cancelar</Button>
            <Button onClick={uploadPhoto} disabled={saving === "photo" || !area}>{saving === "photo" ? "Enviando…" : "Salvar foto"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
