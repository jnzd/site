# A system that refines the toy law in consent.lex: a photo app. Each rule
# says which of the app's own events count as the law's events. Lex then
# checks with Z3 that the app's rules imply the law's.

refine consent

refine type user is string
refine type data is string

suppressable event Upload
    """User {u} uploads photo {p}"""
    u : user
    p : data

event TickConsentBox
    """User {u} ticks the consent box at sign-up"""
    u : user

# Uploading a photo is processing that user's data.
rule "r_Process"
    whenever
        Upload(u, p)
    refine
        Process(p, u)

# Ticking the box is giving consent.
rule "r_GiveConsent"
    whenever
        TickConsentBox(u)
    refine
        GiveConsent(u)
