import NextLink from 'next/link'

/** No prefetch: when one fails on a weak connection, Next.js 16.5 can leave the opened page empty. */
export default function Link(props) {
  return <NextLink prefetch={false} {...props} />
}
