// ==========================================
// 1. SETUP & FUNCTIONS
// ==========================================

#set page(
  paper: "us-letter",
  margin: (x: 0.5in, y: 0.5in),
)
#set text(font: "New Computer Modern", size: 10pt)
#set par(justify: true)
#show link: set text(fill: blue, style: "italic")

// --- The Header Function ---
#let cv-header(col1, col2, col3) = {
  grid(
    columns: (1fr, 1fr, 1fr),
    align: (left, center, right),
    col1,
    block(width: auto, align(left, col2)),
    block(width: auto, align(left, col3))
  )
}

// --- The Description Function ---
#let cv-description(summary, skills) = {
  grid(
    columns: (1.3fr, 1fr),
    gutter: 3em,
    align(left, summary),
    align(left, skills)
  )
  v(0.2em)
}

// --- The Section Function ---
#let cv-section(name) = {
  v(0.2em)
  grid(
    columns: (auto, 1fr),
    gutter: 0.5em,
    align(horizon, text(weight: "bold", size: 1.2em, upper(name))),
    align(horizon, line(length: 100%, stroke: 0.5pt))
  )
  v(0.2em)
}

// --- The Subsection Function ---
#let cv-subsection(
  title: "",
  subtitle: "",
  extra: "",
  description: none
) = {
  block(breakable: false)[
    #grid(
      columns: (auto, 1fr, auto),
      gutter: 1em,
      strong(title),
      align(left, emph(subtitle)),
      align(right, extra)
    )
    #if description != none {
      pad(
        top: 0.2em,
        bottom: 0.2em,
        left: 1em,
        text(
          fill: rgb("#333333"),
          size: 0.95em,
          description
        )
      )
    }
  ]
}

#let cv-list(items) = {
  for item in items {
    cv-subsection(
      title: item.at("title", default: ""),
      subtitle: item.at("subtitle", default: ""),
      extra: item.at("extra", default: ""),
      description: item.at("description", default: none)
    )
  }
}

#let tag(text, color: rgb("#008000")) = {
  box(
    fill: color.lighten(90%),
    stroke: 0.5pt + color,
    inset: (x: 3pt, y: 3pt),
    radius: 2pt,
    baseline: 20%,
    outset: 0pt
  )[
    #text
  ]
}

// ==========================================
// 2. DOCUMENT CONTENT
// ==========================================

// --- Header Section ---
#cv-header(
  [
    *Anh Khoa NGUYEN* \
    Security Software Engineer \
    _US #text(fill: rgb("#00A000"))[Green Card] Status_
  ],
  [
    #link("mailto:ng.akhoa98@gmail.com")[ng.akhoa98\@gmail.com] \
    (+1) 872-262-3174 \
    Chicago, IL, US
  ],
  [
    #link("https://nganhkhoa.github.io")[nganhkhoa.github.io] \
    #link("https://github.com/nganhkhoa")[github.com/nganhkhoa]
  ]
)

// --- Short Description ---
#cv-description(
  text(hyphenate: false)[
    #cv-section("Summary")

    Software Security Engineer and M.S. Computer Science candidate with six years of industry experience. My background encompasses system security, applied cryptography, programming language theory, and AI system integration. Past work involves conducting security audits, researching vulnerabilities in cryptographic implementations (invited Black Hat speaker), developing system-level protection software for enterprise environments, and building AI harnesses and Model Context Protocol (MCP) integrations to support agent-driven vulnerability analysis.
  ],
  [
    #cv-section("Skills")

    #grid(
      columns: (auto, 1fr),
      gutter: 1em,
      [*Programming*],
      [C/C++, Rust, Python, Golang, OCaml, JS],
      [*Technologies*],
      [Linux, Docker, QEMU, LLVM, AWS]
    )
  ]
)

// --- Body ---

#cv-section("Experience")
#cv-list((
  (
    title: "Senior Security Engineer",
    subtitle: link("https://verichains.io/")[Verichains],
    extra: "2019 -- 2025",
    description: [
      - Engaged in security projects and technical audits across multiple disciplines (Mobile, Smart Card, Web3).
      - Transitioned to a core development role for #link("https://bshield.io/en")[BShield], an enterprise banking application protection layer, taking full ownership of its API security modules.
      - Designed and implemented scalable infrastructure solutions to support software deployments across on-premise servers and cloud environments.
      - Partnered with enterprise clients throughout the product lifecycle, providing technical guidance from initial vendor pitches through to system integration and live deployment.
    ]
  ),
))

#cv-section("Projects")
#cv-list((
  (
    title: "LLVM Bitcode to Program Call Graph for C/C++",
    subtitle: [
      #link("https://aicyberchallenge.com/")[AIxCC DARPA Challenge]
    ],
    extra: "2025",
    description: [
      Generate program call graph for C/C++ projects from LLVM bitcode. \
      Works for new LLVM versions with *Opaque Pointer*. \
      Contributed to team #link("https://b3yond.org/team")[42-b3yond-6ug], led by Professor #link("http://xinyuxing.org/")[Xinyu Xing]. \
      #tag("C++") #tag("LLVM")
    ]
  ),
  (
    title: "BShield Application Protection",
    extra: "2023 - 2025",
    description: [
      Implemented API Protection plugins for multiple Gateway/Proxy frameworks (NGINX, Apache, Kong, HAProxy, APISIX, Envoy, Spring/Websphere, Express). \
      Engineered a self-contained custom Linux distribution as a deployment system for on-premise barebone and cloud environments. \
      Protected millions of banking transactions across multiple banks in Vietnam. \
      #tag("C++") #tag("Golang") #tag("Linux") #tag("QEMU") #tag("AWS")
    ]
  ),
  (
    title: "TSSHOCK: Private key recovery for libraries implementing Threshold ECDSA",
    extra: "2023",
    description: [
      GG18/GG20 implementations vulnerabilities discovered. \
      Presented at Black Hat USA 2023: #link("https://www.blackhat.com/us-23/briefings/schedule/#tsshock-breaking-mpc-wallets-and-digital-custodians-for-billion-profit-33343")[blackhat.com/us-23] | #link("https://youtu.be/5mlQb8PEF3A")[youtu.be/5mlQb8PEF3A] \
      #tag("Cryptography")
    ]
  ),
))

#cv-section("Education")
#cv-list((
  (
    title: "M.S. in Computer Science",
    subtitle: "Northwestern University, IL, US",
    extra: text()[(GPA: 4.0/4.0) #h(1em) 2025 -- 12/2026],
    description: [
      Programming Language Research under #link("https://users.cs.northwestern.edu/~christos/")[Prof. Christos Dimoulas]. \
      *Thesis:* #link("https://nganhkhoa.github.io/master-thesis/default.pdf")[Contracts Checking as an Effect].
    ]
  ),
  (
    title: "B.Eng. in Computer Science",
    subtitle: "Ho Chi Minh City University of Technology, Vietnam",
    extra: "2016 -- 2020",
  )
))
