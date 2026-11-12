import { type FormEvent, type Ref, useState } from "react";
import { useNavigate } from "react-router-dom";
import heroFallback from "../assets/hero-tampere.jpg";
import "./Hero.css";

const HERO_IMAGE_URL =
  "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1920&q=80";

type HeroProps = {
  ref?: Ref<HTMLElement>;
};

function Hero({ ref }: HeroProps) {
  const navigate = useNavigate();
  const [location, setLocation] = useState("");
  const [imgSrc, setImgSrc] = useState(HERO_IMAGE_URL);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = location.trim();
    if (trimmed) {
      navigate(`/explore?location=${encodeURIComponent(trimmed)}`);
    } else {
      navigate("/explore");
    }
  }

  return (
    <section className="hero" ref={ref}>
      <div className="hero__image">
        <img
          src={imgSrc}
          alt="A studio apartment in Finland"
          width="1920"
          height="1080"
          onError={() => {
            if (imgSrc !== heroFallback) {
              setImgSrc(heroFallback);
            }
          }}
        />
      </div>
      <div className="hero__scrim" />
      <div className="hero__content">
        <h1 className="hero__headline">
          <span className="line">Find your home</span>
          <span className="line">in Tampere</span>
        </h1>
        <p className="hero__sub">
          Compare rent, utilities, and internet — see the real monthly cost
          before you move.
        </p>
        <form className="hero__search" onSubmit={handleSubmit}>
          <input
            type="text"
            placeholder="Which area should we start in?"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
          <button type="submit" aria-label="Search">
            &rarr;
          </button>
        </form>
      </div>
    </section>
  );
}

export default Hero;
