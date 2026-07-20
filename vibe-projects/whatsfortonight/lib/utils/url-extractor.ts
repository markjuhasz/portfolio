import * as cheerio from 'cheerio';

export async function extractRecipeTextFromUrl(url: string): Promise<string> {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch URL: ${response.statusText}`);
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    // Try to find recipe-specific content
    // Common selectors for recipe content
    const recipeSelectors = [
      '[itemprop="recipe"]',
      '[itemtype*="Recipe"]',
      'article[class*="recipe"]',
      '.recipe-content',
      '.recipe-body',
      'main',
      'article',
    ];

    let recipeText = '';

    // Try each selector
    for (const selector of recipeSelectors) {
      const element = $(selector).first();
      if (element.length > 0) {
        recipeText = element.text().trim();
        if (recipeText.length > 200) {
          // Found substantial content
          break;
        }
      }
    }

    // Fallback: get all text from body
    if (recipeText.length < 200) {
      recipeText = $('body').text().trim();
    }

    // Clean up the text more aggressively
    recipeText = recipeText
      .replace(/\s+/g, ' ') // Replace multiple spaces with single space
      .replace(/\n\s*\n/g, '\n') // Remove empty lines
      .replace(/[^\S\n]+/g, ' ') // Normalize whitespace
      .trim();

    // If we got a lot of text, try to extract just the recipe portion
    // Look for common recipe indicators
    const recipeIndicators = [
      /ingredients?/i,
      /instructions?/i,
      /directions?/i,
      /prep\s*time/i,
      /cook\s*time/i,
      /servings?/i,
    ];

    const hasRecipeContent = recipeIndicators.some((pattern) =>
      pattern.test(recipeText)
    );

    if (!hasRecipeContent && recipeText.length > 5000) {
      // If text is very long and doesn't seem recipe-related, try to find recipe section
      const recipeMatch = recipeText.match(
        /(?:ingredients?|recipe|instructions?)[\s\S]{200,5000}/i
      );
      if (recipeMatch) {
        recipeText = recipeMatch[0];
      }
    }

    return recipeText;
  } catch (error) {
    console.error('Error extracting text from URL:', error);
    throw error;
  }
}

export function isUrl(input: string): boolean {
  try {
    const url = new URL(input);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

