# A system that refines the toy law in privacy.lex: a newsletter app. Each
# rule says which of the app's own events count as the law's events. Lex then
# checks with Z3 that the app's rules imply the law's.

refine privacy

refine type user is string
refine type data is string

suppressable event StoreEmail
    """The app stores email address {e} of user {u}"""
    u : user
    e : data

event TickNewsletterBox
    """User {u} ticks the newsletter box at sign-up"""
    u : user

# Storing an address is processing that user's data.
rule "r_Process"
    whenever
        StoreEmail(u, e)
    refine
        Process(e, u)

# Ticking the box is giving consent.
rule "r_GiveConsent"
    whenever
        TickNewsletterBox(u)
    refine
        GiveConsent(u)
