import React from 'react'
import MdxImageWithRetry from '@/components/UI/MdxImageWithRetry'
import { isAllowedImageUrl } from '@/lib/imageHosts'
import { renderSafeHast } from '@/lib/safeMarkdown'
import './post-prose.css'


function MarkdownImage({ node, src, ...props }) {
    void node;
    return (
        <MdxImageWithRetry
            {...props}
            src={isAllowedImageUrl(src) ? src : undefined}
            width={1200}
            height={675}
            sizes="(min-width: 1024px) 66vw, 100vw"
        />
    );
}

const markdownComponents = {
    img: MarkdownImage,
}

/** `content` is the tree that renderedMarkdown (src/lib/renderedMarkdown.js) returns for the post. */
export default function RenderMdx({ content }) {
    return (
        <div className='article-prose col-span-12 lg:col-span-8 prose prose-lg dark:prose-invert max-w-[68ch] w-full'>
            {renderSafeHast(content, markdownComponents)}
        </div>
    )
}
