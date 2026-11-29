import fs from 'fs';
import path from 'path';

export default async function imageUploadLocal({
  image,
  firstName,
  category,
  id,
}) {
  try {
    // no picture chosen: nothing to write, the UI shows the default avatar.
    if (typeof image !== 'string' || !image.startsWith('data:image/')) {
      return { filePath: '' };
    }
    // remove the 'data:image'
    const base64Data = image.replace(/^data:image\/\w+;base64,/, '');
    // decode the base64 to string data
    const buffer = Buffer.from(base64Data, 'base64');
    // extract the file extension from the base64 string
    const ext = image.substring('data:image/'.length, image.indexOf(';base64'));

    const directoryPath = path.join(
      process.cwd(),
      'public',
      'images',
      category
    );
    const fileName = `${id}.${ext}`;
    const publicPath = path.join(directoryPath, fileName);

    // create the directory if it doesn't exist (it is gitignored, so a
    // fresh clone won't have it)
    fs.mkdirSync(directoryPath, { recursive: true });

    // write the binary data to file on disk
    fs.writeFileSync(publicPath, buffer);
    const filePath = `/images/${category}/${fileName}`;
    return { filePath };
  } catch (error) {
    return { error };
  }
}

export async function deleteImageLocal({ image, category }) {
  try {
    if (!image) return;
    // only ever delete uploaded files inside public/images/<category>/
    const categoryPath = path.join(process.cwd(), 'public', 'images', category);
    const publicPath = path.join(process.cwd(), 'public', image);
    if (!publicPath.startsWith(categoryPath + path.sep)) return;
    if (fs.existsSync(publicPath)) {
      fs.unlinkSync(publicPath);
    }
  } catch (error) {
    // console.log('error', error);
    throw error;
  }
}
