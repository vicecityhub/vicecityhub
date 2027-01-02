import Layout from './components/Layout';
import Factions from './pages/Factions';
import { mountPage } from './lib/mountPage';
import './index.css';

mountPage(import.meta.url, () => (
  <Layout activePage="factions">
    <Factions />
  </Layout>
));
