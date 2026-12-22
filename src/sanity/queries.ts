import { groq } from 'next-sanity'

export const homePageQuery = groq`*[_type == "homePage"][0] {
  heroTagline1,
  heroTagline2,
  hudLabel,
  aboutText,
  heroVideo,
  aktualosciHeading,
  potencjalTitle,
  potencjalBody,
  blogHeading
}`

export const servicesQuery = groq`*[_type == "service"] | order(order asc) {
  _id,
  id,
  label,
  title,
  desc,
  tags,
  image,
  order
}`

export const distributionChannelsQuery = groq`*[_type == "distributionChannel"] | order(order asc) {
  _id,
  tag,
  title,
  desc,
  image,
  order
}`

export const oNasPageQuery = groq`*[_type == "oNasPage"][0] {
  introText,
  missionTitle,
  missionDesc,
  missionItems[] {
    title,
    desc
  },
  certCards[] {
    tag,
    title,
    desc
  },
  fundamentyItems[] {
    title,
    desc
  }
}`

export const uslugiPageQuery = groq`*[_type == "uslugiPage"][0] {
  introText,
  competencies[] {
    id,
    tab,
    title,
    desc,
    tags,
    cta,
    image
  }
}`

export const wspolpracaPageQuery = groq`*[_type == "wspolpracaPage"][0] {
  introText,
  secondText,
  fundamenty[] {
    id,
    title,
    desc
  },
  korzysciTabs[] {
    label,
    id,
    title,
    desc
  },
  ethicsItems[] {
    title,
    desc
  }
}`

export const siteSettingsQuery = groq`*[_type == "siteSettings"][0] {
  companyName,
  nip,
  regon,
  koncesja,
  emailRD,
  emailB2G,
  emailHandel,
  emailBiuro,
  facebookUrl,
  instagramUrl,
  lat,
  lng,
  krs,
  ncage,
  duns,
  bdo,
  uei,
  adresSiedziby,
  adresSklep,
  "logo": logo.asset->url,
  telefon
}`

export const certyfikatyPageQuery = groq`*[_type == "certyfikatyPage"][0] {
  introText,
  certificates[] {
    name,
    desc,
    "fileUrl": file.asset->url
  }
}`

export const navigationQuery = groq`*[_type == "navigation"][0] {
  links[] {
    href,
    label
  }
}`

const postCardFields = `
  _id,
  title,
  "slug": slug.current,
  publishedAt,
  coverImage,
  excerpt,
  "bodyExcerpt": pt::text(body[0..2]),
  tags,
  featured
`

export const newsPostsQuery = groq`*[_type == "newsPost"] | order(publishedAt desc) {
  ${postCardFields}
}`

export const blogPostsQuery = groq`*[_type == "blogPost"] | order(publishedAt desc) {
  ${postCardFields}
}`

export const latestNewsQuery = groq`*[_type == "newsPost"] | order(publishedAt desc)[0..2] {
  ${postCardFields}
}`

export const latestBlogQuery = groq`*[_type == "blogPost"] | order(publishedAt desc)[0..2] {
  ${postCardFields}
}`

export const newsPostBySlugQuery = groq`*[_type == "newsPost" && slug.current == $slug][0] {
  ${postCardFields},
  body[] {
    ...,
    _type == "postImage" => {
      ...,
      image {
        ...,
        asset->
      }
    }
  }
}`

export const otherNewsPostsQuery = groq`*[_type == "newsPost" && slug.current != $slug] | order(publishedAt desc)[0..2] {
  _id,
  title,
  "slug": slug.current,
  publishedAt,
  coverImage,
  excerpt,
  "bodyExcerpt": pt::text(body[0..2]),
  tags,
  featured
}`

export const shopPageQuery = groq`*[_type == "shopPage"][0] {
  title,
  sections[] {
    _key,
    _type,
    heading,
    subtitle,
    image,
    videoPath,
    video { asset->{ url } },
    ctaText,
    ctaLink,
    ctaSecondaryText,
    ctaSecondaryLink,
    theme,
    height,
    selectionMode,
    productIds,
    limit,
    layout,
    background,
    columns,
    variant,
    body,
    maxWidth,
    message,
    type,
    link,
    linkText,
    slides[] {
      _key,
      heading,
      subtitle,
      ctaText,
      ctaLink,
      image,
      mobileImage
    },
    tiles[] {
      _key,
      label,
      description,
      image,
      icon,
      background,
      link,
      tag,
      ctaText
    },
    items[] {
      _key,
      icon,
      label,
      subtext,
      value,
      name,
      logo,
      link,
      question,
      answer
    }
  }
}`

export const blogPostBySlugQuery = groq`*[_type == "blogPost" && slug.current == $slug][0] {
  ${postCardFields},
  body[] {
    ...,
    _type == "postImage" => {
      ...,
      image {
        ...,
        asset->
      }
    }
  }
}`
