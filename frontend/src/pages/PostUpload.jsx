import useDraft from '../useDraft';
import { useState, useRef, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { postService } from '../services/api';
import Navbar from '../components/Navbar';

const MAX_CAPTION = 500;
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const PostUpload = () => {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [caption, setCaption, retryId] = useDraft('caption');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(
      () => navigate('/dashboard', { state: { notice: 'Post published.' } }),
      2000,
    );
    return () => clearTimeout(timer);
  }, [success, navigate]);
  // Validate and preview image
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    setError('');

    if (!file) {
      setImageFile(null);
      setImagePreview('');
      return;
    }

    // Client-side type check
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError('Invalid file type. Only JPEG, PNG, and WebP images are allowed.');
      setImageFile(null);
      setImagePreview('');
      return;
    }

    // Client-side size check
    if (file.size > MAX_FILE_SIZE) {
      setError('File too large. Maximum size is 5 MB.');
      setImageFile(null);
      setImagePreview('');
      return;
    }

    setImageFile(file);

    const reader = new FileReader();
    reader.onloadend = () => setImagePreview(reader.result);
    reader.readAsDataURL(file);
  };

  const handleRemoveImage = () => {
    setImageFile(null);
    setImagePreview('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setSuccess('');

    if (!imageFile) {
      setError('Please select an image to upload.');
      return;
    }

    setLoading(true);

    try {
      const id = retryId || crypto.randomUUID();
      setCaption(caption, id);
      await postService.createPost(imageFile, caption, id);
      setCaption('');
      setSuccess('Post created successfully! Redirecting to feed…');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create post. Please try again.');
      setLoading(false);
    }
  };

  return (
    <div className="profile-page-wrapper">
      <Navbar />

      <main id="main-content" className="profile-main-container">
        <div className="tab-pane-card" style={{ maxWidth: '680px', margin: '0 auto' }}>
          <div className="pane-header">
            <h1>Create a post</h1>
            <p>Share a moment with your campus community</p>
          </div>

          {/* Feedback banners */}
          {error && (
            <div className="notification-banner notif-error" role="alert">
              {error}
            </div>
          )}
          {success && (
            <div className="notification-banner notif-success" role="status">
              ✓ {success}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {caption && !imageFile && <p role="status">Caption retained. Select the image again before publishing.</p>}
            <div className="avatar-edit-section">
              <label className="section-label" htmlFor="post-image-input">
                Photo <span style={{ color: 'var(--error)' }}>*</span>
              </label>

              {imagePreview ? (
                <div className="post-upload-preview">
                  <img src={imagePreview} alt="Preview of post" className="post-preview-img" />
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleRemoveImage}
                    className="btn-outline btn-remove-photo"
                    aria-label="Remove selected image"
                  >
                    ✕ Remove
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="post-upload-dropzone"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <span aria-hidden="true" className="dropzone-icon">
                    ＋
                  </span>
                  <span className="dropzone-text">Select an image</span>
                  <span className="field-hint">JPEG, PNG, or WebP · Max 5 MB</span>
                </button>
              )}

              <input
                id="post-image-input"
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept="image/jpeg,image/png,image/webp"
                style={{ display: 'none' }}
              />
            </div>

            {/* Caption */}
            <div className="input-field-group">
              <div className="field-label-row">
                <label htmlFor="post-caption">Caption</label>
                <span className="char-count" aria-live="polite">
                  {caption.length}/{MAX_CAPTION}
                </span>
              </div>
              <textarea
                disabled={loading}
                id="post-caption"
                name="caption"
                rows="3"
                maxLength={MAX_CAPTION}
                placeholder="Write a caption…"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="styled-textarea"
              />
            </div>

            <div className="form-submit-row">
              <Link
                to="/dashboard"
                className="btn-outline"
                style={{ textDecoration: 'none', marginRight: '0.75rem' }}
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={loading || !imageFile}
                className="btn-primary"
                style={{ minWidth: '150px' }}
              >
                {loading ? (
                  <>
                    <svg
                      className="spinner"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      aria-hidden="true"
                    >
                      <circle
                        cx="12"
                        cy="12"
                        r="10"
                        strokeDasharray="31.4 31.4"
                        strokeLinecap="round"
                      />
                    </svg>
                    Uploading…
                  </>
                ) : (
                  'Share Post'
                )}
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
};

export default PostUpload;
